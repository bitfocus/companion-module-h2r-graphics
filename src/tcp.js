import io from 'socket.io-client'

import {
	graphicToReadableLabel,
	replaceWithDataSource,
	ografStepInfo,
	mediaFileName,
	msToString,
	buildLayers,
	buildLayerRef,
} from './utils.js'
import {
	startStopTimer,
	startStopVideoAudioTimer,
	startStopBuildTimers,
	buildTimerElements,
	buildTimerValues,
	MS_TIMER_TYPES,
	timerMsValues,
	speakerTimerWarningValues,
	pickActiveTimer,
	ACTIVE_TIMER_VARIABLES,
	activeTimerValues,
	trackAddedTime,
} from './timer.js'

let socket = null

export const init_http = (self) => {
	if (!self.config.host) {
		return
	}
	const uri = `http://${self.config.host}:${self.config.portV2}`
	socket = io.connect(uri, {
		transports: ['websocket'],
		forceNew: true,
	})

	socket.on('connect', () => {
		self.updateStatus('ok')
	})

	socket.on('error', (err) => {
		self.updateStatus('Error')

		console.log('error', err)
	})

	socket.on('disconnect', () => {
		self.updateStatus('Disconnected')
	})

	socket.on('connected', () => {
		self.updateStatus('ok')
	})

	socket.on('updateFrontend', (data) => {
		if (data.projects[self.config.projectId] === undefined) {
			self.updateStatus(`Project "${self.config.projectId}" not found.`)
			return self.log('info', `H2R Graphics project (${self.config.projectId}) not found!`)
		}

		if (data.projects) {
			self.updateStatus(`ok`)
			self.PROJECTS = data.projects
			self.SELECTED_PROJECT_GRAPHICS = data.projects[self.config.projectId].cues || []
			self.SELECTED_PROJECT_MEDIA = data.projects[self.config.projectId].media || []
			self.SELECTED_PROJECT_THEMES = data.projects[self.config.projectId].themes || {}
			self.SELECTED_PROJECT_VARIABLES = data.projects[self.config.projectId].dynamicText || {}
			self.SELECTED_PROJECT_DYNAMIC_LISTS = data.projects[self.config.projectId].dynamicLists || []
			self.SELECTED_PROJECT_GOOGLE_SHEETS = data.projects[self.config.projectId].sheets || {}

			const dynamicText = data.projects[self.config.projectId].dynamicText || {}
			const variables = []
			const variableValues = {}

			// On unless the project says false, as in the app's Run menu (H2R Graphics 3.6).
			const autoCueNext = data.projects[self.config.projectId].autoCueNext !== false
			variables.push({ variableId: 'auto_cue_next', name: 'Auto-cue next after Run (on/off)' })
			variableValues['auto_cue_next'] = autoCueNext ? 'on' : 'off'

			// The "current timer" (active_timer_*) follows the timer on air, else the one
			// run last. Set before the cues so their timer ticks update it too.
			const cues = data.projects[self.config.projectId].cues || []
			const previousStates = self.TIMER_STATES
			self.TIMER_STATES = {}
			for (const t of cues.filter((t) => MS_TIMER_TYPES.includes(t?.type))) {
				self.TIMER_STATES[t.id] = t.state
				if (previousStates && t.state === 'running' && previousStates[t.id] !== 'running') {
					self.LAST_RUN_TIMER_ID = t.id
				}
			}
			trackAddedTime(self, cues)
			const activeTimer = pickActiveTimer(cues, self.LAST_RUN_TIMER_ID)
			self.ACTIVE_TIMER_ID = activeTimer?.id ?? null
			variables.push(...ACTIVE_TIMER_VARIABLES)
			Object.assign(variableValues, activeTimerValues(activeTimer, self.TIMER_ADDED_MS[activeTimer?.id] ?? 0))

			const addCueVariables = (c) => {
				const { id, label, contents } = graphicToReadableLabel(c)
				variables.push({
					variableId: `graphic_${id}_contents`,
					name: label,
				})
				variables.push({
					variableId: `graphic_${id}_label`,
					name: label,
				})
				variableValues[`graphic_${id}_label`] = c.label || id

				// Status lets a button react to a graphic going on and off air, which matters
				// for graphics with an onAirDuration that hide themselves after a few seconds.
				variables.push({
					variableId: `graphic_${id}_status`,
					name: `${label}: Status`,
				})
				variableValues[`graphic_${id}_status`] = c.status || 'offair'

				// A plain on air/off air flag, easier to test on a button than the raw status.
				// "coming" and "going" are transitions, so count as on air.
				variables.push({
					variableId: `graphic_${id}_on_air`,
					name: `${label}: On air`,
				})
				variableValues[`graphic_${id}_on_air`] = ['coming', 'onair', 'going'].includes(c.status)

				// Which outputs this graphic appears on. Output one is on unless explicitly
				// disabled; the rest are off unless explicitly enabled.
				variables.push({
					variableId: `graphic_${id}_outputs`,
					name: `${label}: Outputs`,
				})
				variableValues[`graphic_${id}_outputs`] = [
					['outputOne', '1'],
					['outputTwo', '2'],
					['outputThree', '3'],
					['outputFour', '4'],
					['outputUtility', 'U'],
				]
					.filter(([key]) => (c[key] === undefined ? key === 'outputOne' : c[key] === true))
					.map(([, name]) => name)
					.join(', ')

				if (['lower_third', 'lower_third_animated'].includes(c.type)) {
					// Lower thirds have a third line, animated ones only have two.
					const lines = [
						['first_line', c.line_one],
						['second_line', c.line_two],
						...(c.type === 'lower_third' ? [['third_line', c.line_three]] : []),
					]

					lines.forEach(([name, value]) => {
						variables.push({
							variableId: `graphic_${id}_${name}`,
							name: `${label}: ${name.replace('_', ' ')}`,
						})
						variableValues[`graphic_${id}_${name}`] = replaceWithDataSource(
							value || '',
							self.SELECTED_PROJECT_VARIABLES,
							self.SELECTED_PROJECT_DYNAMIC_LISTS,
						)
					})
				}

				if (c.type === 'build') {
					// Each text item's value is stored flat on the cue, keyed by item id,
					// falling back to the item's default when it hasn't been set.
					Object.entries(c.items || {})
						.filter(([, item]) => item?.type === 'STRING')
						.forEach(([itemId, item]) => {
							const variableId = `graphic_${id}_${itemId}`
							variables.push({
								variableId,
								name: `${label}: ${item._id || itemId}`,
							})
							variableValues[variableId] = replaceWithDataSource(
								c[itemId] || item.default || '',
								self.SELECTED_PROJECT_VARIABLES,
								self.SELECTED_PROJECT_DYNAMIC_LISTS,
							)
						})

					// Timer elements (3.5+) get a live HH:MM:SS value and their run state.
					const timers = buildTimerElements(c)
					timers.forEach(([itemId, item]) => {
						variables.push(
							{
								variableId: `graphic_${id}_${itemId}`,
								name: `${label}: ${item._id || itemId} (HH:MM:SS)`,
							},
							{
								variableId: `graphic_${id}_${itemId}_state`,
								name: `${label}: ${item._id || itemId} state (running/paused/reset)`,
							},
							{
								variableId: `graphic_${id}_${itemId}_duration_ms`,
								name: `${label}: ${item._id || itemId} Duration (ms)`,
							},
							{
								variableId: `graphic_${id}_${itemId}_elapsed_ms`,
								name: `${label}: ${item._id || itemId} Elapsed (ms)`,
							},
							{
								variableId: `graphic_${id}_${itemId}_remaining_ms`,
								name: `${label}: ${item._id || itemId} Remaining (ms, negative when over)`,
							},
						)
					})
					Object.assign(variableValues, buildTimerValues(c, self.TIMER_ADDED_MS))
					startStopBuildTimers(self, c)
				}

				if (c.type === 'ograf') {
					const { step, steps } = ografStepInfo(c)
					variables.push(
						{
							variableId: `graphic_${id}_step`,
							name: `${label}: Current step`,
						},
						{
							variableId: `graphic_${id}_steps`,
							name: `${label}: Number of steps (-1 if unknown)`,
						},
					)
					variableValues[`graphic_${id}_step`] = step + 1
					variableValues[`graphic_${id}_steps`] = steps
				}

				if (c.type === 'build') {
					for (const [itemId, item] of buildLayers(c)) {
						variables.push({
							variableId: `graphic_${id}_${itemId}_visible`,
							name: `${label}: ${buildLayerRef(itemId, item)} visible (true/false)`,
						})
						variableValues[`graphic_${id}_${itemId}_visible`] = !item?.hidden
					}
				}

				const fileName = mediaFileName(c, self.SELECTED_PROJECT_MEDIA)
				if (fileName !== null) {
					variables.push({
						variableId: `graphic_${id}_filename`,
						name: `${label}: File name`,
					})
					variableValues[`graphic_${id}_filename`] = fileName
				}

				if (['video', 'audio'].includes(c.type)) {
					const length = parseFloat(c.length)
					variables.push({
						variableId: `graphic_${id}_length`,
						name: `${label}: Length (HH:MM:SS)`,
					})
					variableValues[`graphic_${id}_length`] = length > 0 ? msToString(Math.floor(length) * 1000) : ''
					variables.push({
						variableId: `graphic_${id}_length_ms`,
						name: `${label}: Length (ms)`,
					})
					variableValues[`graphic_${id}_length_ms`] = length > 0 ? Math.round(length * 1000) : ''
					variables.push({
						variableId: `graphic_${id}_playing`,
						name: `${label}: Playing status`,
					})
					variableValues[`graphic_${id}_playing`] = c.playing
					variables.push({
						variableId: `graphic_${id}_remaining`,
						name: `${label}: Time remaining (HH:MM:SS)`,
					})
					variables.push({
						variableId: `graphic_${id}_hh`,
						name: `${label}: Time remaining (HH)`,
					})
					variables.push({
						variableId: `graphic_${id}_mm`,
						name: `${label}: Time remaining (MM)`,
					})
					variables.push({
						variableId: `graphic_${id}_ss`,
						name: `${label}: Time remaining (SS)`,
					})
					variables.push({
						variableId: `graphic_${id}_remaining_ms`,
						name: `${label}: Time remaining (ms)`,
					})

					startStopVideoAudioTimer(self, c)
				}

				if (['score'].includes(c.type)) {
					c.scores.forEach((score, sI) => {
						const scoreGrouped = []
						score.forEach((level, lI) => {
							if (lI + 1 > c.levels) return
							const variableId = `graphic_${id}_team_${sI + 1}_level_${lI + 1}_score`
							variables.push({
								variableId,
								name: `Score - Team ${sI + 1}, Level ${lI + 1}`,
							})
							scoreGrouped.push(level.score)
							variableValues[variableId] = level.score
						})
						const variableIdGrouped = `graphic_${id}_team_${sI + 1}_score`
						variables.push({
							variableId: variableIdGrouped,
							name: `Score - Team ${sI + 1}`,
						})
						variableValues[variableIdGrouped] = scoreGrouped.join(c.delimiter || '-')
					})

					// activeTeam is 1-based; "None" in the app stores a non-numeric value.
					const activeTeam = Number.isInteger(c.activeTeam) && c.activeTeam > 0 ? c.activeTeam : null
					variables.push(
						{
							variableId: `graphic_${id}_active_team`,
							name: `Score - Active team number`,
						},
						{
							variableId: `graphic_${id}_active_team_name`,
							name: `Score - Active team name`,
						},
					)
					variableValues[`graphic_${id}_active_team`] = activeTeam ?? ''
					variableValues[`graphic_${id}_active_team_name`] = activeTeam ? (c.teams?.[activeTeam - 1]?.name ?? '') : ''
				}

				// A Social graphic added from the Social page or Add graphic (H2R Graphics 3.6)
				// holds only a placeholder message: no author, source or id until one is sent.
				if (['social'].includes(c.type)) {
					variables.push({
						variableId: `graphic_${id}_author_display_name`,
						name: `Social - Author (${id})`,
					})
					variableValues[`graphic_${id}_author_display_name`] = c.chat?.authorDetails?.displayName ?? ''

					variables.push({
						variableId: `graphic_${id}_author_profile_image_url`,
						name: `Social - Author Profile Image URL (${id})`,
					})
					variableValues[`graphic_${id}_author_profile_image_url`] = c.chat?.authorDetails?.profileImageUrl ?? ''

					variables.push({
						variableId: `graphic_${id}_source`,
						name: `Social - Source (${id})`,
					})
					variableValues[`graphic_${id}_source`] = c.chat?.source ?? ''

					variables.push({
						variableId: `graphic_${id}_chat_type`,
						name: `Social - Chat Type (${id})`,
					})

					variableValues[`graphic_${id}_chat_type`] = c.chat?.snippet?.type ?? ''

					variables.push({
						variableId: `graphic_${id}_chat_id`,
						name: `Social - Chat ID (${id})`,
					})

					variableValues[`graphic_${id}_chat_id`] = c.chat?.id ?? ''

					variables.push({
						variableId: `graphic_${id}_use_custom_image`,
						name: `Social - Use Custom Image (${id})`,
					})

					variableValues[`graphic_${id}_use_custom_image`] = c.useCustomImage || false

					variables.push({
						variableId: `graphic_${id}_custom_image`,
						name: `Social - Custom Image (${id})`,
					})

					variableValues[`graphic_${id}_custom_image`] = c.customImage || ''

					variables.push({
						variableId: `graphic_${id}_celebration`,
						name: `Social - Celebration (${id})`,
					})

					variableValues[`graphic_${id}_celebration`] = c.sponsoredCelebration || ''
				}

				if (
					[
						'time_countdown',
						'time_countup',
						'time_to_tod',
						'big_time_countdown',
						'big_time_countup',
						'big_time_to_tod',
						'utility_speaker_timer',
					].includes(c.type)
				) {
					variables.push(
						{
							variableId: `graphic_${id}_hh`,
							name: `Hours (${id})`,
						},
						{
							variableId: `graphic_${id}_mm`,
							name: `Minutes (${id})`,
						},
						{
							variableId: `graphic_${id}_ss`,
							name: `Seconds (${id})`,
						},
					)
					if (MS_TIMER_TYPES.includes(c.type)) {
						variables.push(
							{ variableId: `graphic_${id}_duration_ms`, name: `${label}: Duration (ms)` },
							{ variableId: `graphic_${id}_elapsed_ms`, name: `${label}: Elapsed (ms)` },
							{
								variableId: `graphic_${id}_remaining_ms`,
								name: `${label}: Remaining (ms, negative when over)`,
							},
							{ variableId: `graphic_${id}_state`, name: `${label}: State (running/paused/reset)` },
						)
						Object.assign(variableValues, timerMsValues(c, self.TIMER_ADDED_MS[id] ?? 0))
					}
					if (c.type === 'utility_speaker_timer') {
						variables.push(
							{ variableId: `graphic_${id}_warning_s`, name: `${label}: Warning time (s remaining)` },
							{ variableId: `graphic_${id}_critical_s`, name: `${label}: Critical time (s remaining)` },
						)
						Object.assign(variableValues, speakerTimerWarningValues(c))
					}
					return startStopTimer(self, c)
				}
				variableValues[`graphic_${id}_contents`] = replaceWithDataSource(
					contents,
					self.SELECTED_PROJECT_VARIABLES,
					self.SELECTED_PROJECT_DYNAMIC_LISTS,
				)
			}
			// One graphic with data the module doesn't expect shouldn't take the connection down.
			for (const c of data.projects[self.config.projectId].cues || []) {
				try {
					addCueVariables(c)
				} catch (e) {
					self.log('warn', `Skipped variables for graphic ${c?.id} (${c?.type}): ${e.message}`)
				}
			}
			Object.entries(dynamicText).map(([id, val]) => {
				variables.push({
					variableId: id,
					name: id,
				})
				variableValues[id] = val
			})

			const dynamicLists = data.projects[self.config.projectId].dynamicLists || []

			for (let [index, dynamicList] of dynamicLists.entries()) {
				// The app keeps the selected row number on row 0, cell 0.
				const selectedValue = dynamicList?.[0]?.[0]?.selected

				variables.push({
					variableId: `list${index + 1}_selected_row_number`,
					name: `Dynamic List ${index + 1} Selected Row Number`,
				})
				variableValues[`list${index + 1}_selected_row_number`] = selectedValue ?? ''
			}

			self.setVariableDefinitions(variables)
			self.setVariableValues(variableValues)
		}

		self.updateActions()
		self.updatePresets()
		self.updateFeedbacks()
		self.checkFeedbacks('graphic_status', 'score_active_team', 'auto_cue_next', 'build_layer_visible')
	})
}
