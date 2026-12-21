import got from 'got'

import {
	graphicToReadableLabel,
	durationToSeconds,
	durationToString,
	resolveGraphicId,
	ografStepInfo,
	buildLayerOptions,
	chosenBuildLayer,
} from './utils.js'
import { splitHex } from '@companion-module/base'

const GRAPHIC_STATUS_TOGGLES = [
	{ id: 'coming', label: 'Show' },
	{ id: 'going', label: 'Hide' },
	{ id: 'toggle', label: 'Toggle on/off air' },
	{ id: 'cued', label: 'Cue on' },
	{ id: 'cuedoff', label: 'Cue off' },
	{ id: 'toggle-cued', label: 'Toggle Cued on/off' },
]

const DRAW_BRUSH_SIZES = [
	{ label: 'Extra small', id: 1 },
	{ label: 'Small', id: 3 },
	{ label: 'Medium', id: 6 },
	{ label: 'Large', id: 8 },
	{ label: 'Extra large', id: 10 },
]

// Each cue carries a boolean per output. Output one is on unless explicitly set to
// false; every other output is off unless explicitly true. Add to this list as the
// app gains outputs.
const GRAPHIC_OUTPUTS = [
	{ id: 'outputOne', label: '1' },
	{ id: 'outputTwo', label: '2' },
	{ id: 'outputThree', label: '3' },
	{ id: 'outputFour', label: '4' },
	{ id: 'outputUtility', label: 'Utility' },
]

const GRAPHIC_POSITION_OPTIONS = [
	{ id: 'tl', label: 'Top Left' },
	{ id: 'tc', label: 'Top Middle' },
	{ id: 'tr', label: 'Top Right' },
	{ id: 'ml', label: 'Middle Left' },
	{ id: 'mc', label: 'Middle' },
	{ id: 'mr', label: 'Middle Right' },
	{ id: 'bl', label: 'Bottom Left' },
	{ id: 'bc', label: 'Bottom Middle' },
	{ id: 'br', label: 'Bottom Right' },
]

export const actionsV2 = (self) => {
	let SELECTED_PROJECT_GRAPHICS = self.SELECTED_PROJECT_GRAPHICS || []
	let SELECTED_PROJECT_MEDIA = self.SELECTED_PROJECT_MEDIA || []
	let SELECTED_PROJECT_THEMES = self.SELECTED_PROJECT_THEMES || {}
	let SELECTED_PROJECT_GOOGLE_SHEETS = self.SELECTED_PROJECT_GOOGLE_SHEETS || {}
	let SELECTED_PROJECT_VARIABLES = self.SELECTED_PROJECT_VARIABLES || {}

	// Text variables come from the project itself, so the list grows with however many
	// the user has defined. dynamicText also holds other data sources (lists, sheets etc)
	// which updateVariableText can't set, so only offer the [text.x] ones.
	// [text.1] to [text.6] are always listed, so they stay selectable before the module
	// has connected or when the project hasn't reported them yet.
	const DEFAULT_TEXT_VARIABLES = ['text.1', 'text.2', 'text.3', 'text.4', 'text.5', 'text.6']

	const TEXT_VARIABLE_CHOICES = [
		...new Set([
			...DEFAULT_TEXT_VARIABLES,
			...Object.keys(SELECTED_PROJECT_VARIABLES).filter((id) => /^text\.\d+$/.test(id)),
		]),
	]
		// Sort numerically so [text.10] follows [text.9].
		.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
		.map((id) => ({
			id,
			label: `[${id}]`,
		}))

	// Build graphics hold their elements in `items`; the text ones are the editable bits.
	const buildTextItems = (graphic) => Object.entries(graphic?.items || {}).filter(([, item]) => item?.type === 'STRING')

	const BUILD_GRAPHICS = SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'build')

	// H2R Graphics 3.5+ lets the timer routes drive TIMER elements inside Build graphics.
	// Only countdowns and count ups have run/pause state; clock modes (time of day, to a
	// time) can't be controlled, so graphics with only those aren't offered.
	const buildTimerItems = (graphic) =>
		Object.entries(graphic?.items || {}).filter(
			([, item]) => item?.type === 'TIMER' && ['countdown', 'countup', undefined].includes(item.mode),
		)
	const BUILD_TIMER_GRAPHICS = BUILD_GRAPHICS.filter((c) => buildTimerItems(c).length > 0)

	const TIMER_GRAPHIC_TYPES = [
		'utility_speaker_timer',
		'time_countdown',
		'time_countup',
		'big_time_countdown',
		'big_time_countup',
	]
	// The older Time / Big Timer graphics keep their duration as an HH:MM:SS string. From
	// 3.5 the jump and duration routes understand that (earlier versions crashed the
	// graphic), but they still can't be run, paused or reset over the API.
	const isLegacyTimer = (c) => ['time', 'big_time'].includes(c.type) && ['countdown', 'countup'].includes(c.timerType)

	const timerGraphicOption = ({ legacy = false } = {}) => ({
		type: 'dropdown',
		label: 'Graphic',
		id: 'graphicId',
		choices: SELECTED_PROJECT_GRAPHICS.filter(
			(c) => TIMER_GRAPHIC_TYPES.includes(c.type) || BUILD_TIMER_GRAPHICS.includes(c) || (legacy && isLegacyTimer(c)),
		).map((c) => {
			const { id, label } = graphicToReadableLabel(c)
			return { id, label }
		}),
		allowCustom: true,
		minChoicesForSearch: 0,
		tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
	})

	// One list of every Build timer element, labelled with its graphic. The app matches
	// `item` against the element's key or the custom ID set in the builder, so prefer the
	// custom ID - it survives the graphic being rebuilt or copied to another project.
	const timerItemOption = {
		type: 'dropdown',
		label: 'Timer element',
		id: 'item',
		default: '',
		choices: [
			{ id: '', label: 'All timers in the graphic' },
			...BUILD_TIMER_GRAPHICS.flatMap((c) =>
				buildTimerItems(c).map(([itemId, item]) => ({
					id: item._id || itemId,
					label: `${c.name || 'Build'}: ${item._id || itemId} (${item.mode === 'countup' ? 'count up' : 'countdown'})`,
				})),
			),
		],
		allowCustom: true,
		minChoicesForSearch: 0,
		tooltip: 'Build graphics only. Pick one timer element, or enter its ID as set in the builder.',
		// Only shown for Build graphics. Labels are included so a graphic picked by its
		// label still shows the option.
		isVisibleData: BUILD_TIMER_GRAPHICS.flatMap((c) => [c.id, (c.label || '').trim().toLowerCase()]).filter(Boolean),
		isVisible: (values, data) =>
			data.includes(
				String(values.graphicId ?? '')
					.trim()
					.toLowerCase(),
			) || data.includes(values.graphicId),
	}

	// Timer routes take an optional ?item= to target one Build timer element.
	const timerCommand = async (action, route) => {
		const item = (await self.parseVariablesInString(String(action.options.item ?? ''))).trim()
		const cmd = `graphic/${action.options.graphicId}/timer/${route}`
		return item ? `${cmd}?item=${encodeURIComponent(item)}` : cmd
	}

	const SCORE_GRAPHICS = SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'score')
	const OGRAF_GRAPHICS = SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'ograf')

	// Score graphics start with two teams but more can be added, so offer as many as the
	// biggest score graphic in the project has.
	const SCORE_TEAM_CHOICES = Array.from(
		{ length: Math.max(2, ...SCORE_GRAPHICS.map((c) => (Array.isArray(c.teams) ? c.teams.length : 0))) },
		(_, i) => ({ id: `${i + 1}`, label: `${i + 1}` }),
	)

	const graphicChoices = (graphics) =>
		graphics.map((c) => {
			const { id, label } = graphicToReadableLabel(c)
			return { id, label }
		})

	const GOOGLE_SHEET_CHOICES = Object.entries(SELECTED_PROJECT_GOOGLE_SHEETS).map(([key, sheet]) => ({
		id: key,
		label: `${sheet.sheetTab} (${sheet.sheetId})`,
	}))

	// The sheet dropdowns allow custom values so a sheet can be picked at runtime. A typed
	// value may contain variables, and can reference the sheet by its internal id, its tab
	// name or its sheet id - the internal ids aren't meaningful to users writing expressions.
	const resolveGoogleSheet = async (value) => {
		if (SELECTED_PROJECT_GOOGLE_SHEETS[value]) return SELECTED_PROJECT_GOOGLE_SHEETS[value]

		const parsed = (await self.parseVariablesInString(value || '')).trim()
		if (SELECTED_PROJECT_GOOGLE_SHEETS[parsed]) return SELECTED_PROJECT_GOOGLE_SHEETS[parsed]

		const match = Object.values(SELECTED_PROJECT_GOOGLE_SHEETS).find(
			(sheet) => sheet.sheetTab === parsed || sheet.sheetId === parsed,
		)
		if (match) return match

		// Fall back to treating the value as "sheetId/sheetTab" so sheets that aren't in the
		// project list yet can still be targeted.
		const [sheetId, ...tabParts] = parsed.split('/')
		if (sheetId && tabParts.length > 0) return { sheetId, sheetTab: tabParts.join('/') }

		self.log('warn', `Google Sheet "${parsed}" not found in project.`)
		return null
	}

	const sendHttpMessage = async (cmd = '', body = {}) => {
		var baseUri = `http://${self.config.host}:${self.config.portV2}/api/${self.config.projectId}`

		// Graphic commands are addressed as graphic/<id>/..., so resolve that segment here
		// and every action gets label matching without repeating the lookup 30-odd times.
		const command = cmd.replace(/^graphic\/([^/]+)/, (_match, graphicId) => {
			const resolved = resolveGraphicId(decodeURIComponent(graphicId), SELECTED_PROJECT_GRAPHICS)
			return `graphic/${resolved}`
		})

		self.log('debug', `ATTEMPTING ${baseUri}/${command}`)
		// Many callbacks don't await this, so a thrown error (404 for an unknown graphic,
		// H2R closed, wrong project ID) would be an unhandled rejection and crash the module.
		try {
			await got.post(`${baseUri}/${command}`, {
				json: {
					...body,
				},
			})
		} catch (e) {
			self.log('warn', `H2R ${command} failed: ${e.response?.statusCode ?? ''} ${e.message}`)
		}
	}

	return {
		run: {
			name: 'Run',
			options: [],
			callback: async () => {
				sendHttpMessage(`run`)
			},
		},
		clear: {
			name: 'Hide all',
			options: [
				{
					type: 'dropdown',
					label: 'Output',
					id: 'output',
					default: 'all',
					choices: [
						{ id: 'all', label: 'All outputs' },
						{ id: '1', label: 'Output 1' },
						{ id: '2', label: 'Output 2' },
						{ id: '3', label: 'Output 3' },
						{ id: '4', label: 'Output 4' },
						{ id: 'utility', label: 'Utility' },
					],
					tooltip:
						'Hide only the graphics set to show on one output (H2R Graphics 3.6). A graphic on several outputs leaves all of them.',
				},
			],
			callback: async (action) => {
				const output = action.options.output
				// Actions saved before the option existed have no output: hide everything.
				sendHttpMessage(output && output !== 'all' ? `clear/${output}` : `clear`)
			},
		},
		autoCueNext: {
			name: 'Auto-cue next after Run',
			description: 'Cue the next graphic in the rundown each time Run is pressed. Needs H2R Graphics 3.6.',
			options: [
				{
					type: 'dropdown',
					label: 'Auto-cue next',
					id: 'state',
					default: 'toggle',
					choices: [
						{ id: 'on', label: 'On' },
						{ id: 'off', label: 'Off' },
						{ id: 'toggle', label: 'Toggle' },
					],
				},
			],
			callback: async (action) => {
				await sendHttpMessage(`autoCueNext/${action.options.state}`)
			},
		},
		draw_on: {
			name: 'Draw on screen - On',
			options: [],
			callback: async () => {
				sendHttpMessage(`draw/on`)
			},
		},
		draw_off: {
			name: 'Draw on screen - Off',
			options: [],
			callback: async () => {
				sendHttpMessage(`draw/off`)
			},
		},
		draw_size: {
			name: 'Draw on screen - Set brush size',
			options: [
				{
					type: 'dropdown',
					label: 'Brush size',
					id: 'size',
					default: DRAW_BRUSH_SIZES[3].id,
					choices: DRAW_BRUSH_SIZES,
				},
			],
			callback: async (action) => {
				sendHttpMessage(`draw/size/${action.options.size}`)
			},
		},
		draw_color: {
			name: 'Draw on screen - Set color',
			options: [
				{
					id: 'color',
					type: 'colorpicker',
					label: 'Brush color',
					default: 'rgb(255, 0, 0)',
				},
			],
			callback: async (action) => {
				const color = splitHex(action.options.color)
				console.log('COLOUR', color)
				sendHttpMessage(`draw/color/${color.split('#')[1]}`)
			},
		},
		showHide: {
			name: 'Show/Hide graphic',
			options: [
				{
					type: 'dropdown',
					label: 'Show/Hide',
					id: 'status',
					default: 'coming',
					choices: GRAPHIC_STATUS_TOGGLES,
				},
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
			],
			callback: async (action) => {
				sendHttpMessage(`graphic/${action.options.graphicId}/update`, {
					status: action.options.status,
				})
			},
		},
		setGraphicOutputs: {
			name: 'Add/Remove graphic from output',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'multidropdown',
					label: 'Outputs',
					id: 'outputs',
					default: ['outputOne'],
					choices: GRAPHIC_OUTPUTS,
					minChoicesForSearch: 0,
					tooltip: 'Which outputs this graphic appears on.',
				},
				{
					type: 'dropdown',
					label: 'Action',
					id: 'mode',
					default: 'set',
					choices: [
						{ id: 'set', label: 'Set to exactly these outputs' },
						{ id: 'add', label: 'Add to these outputs' },
						{ id: 'remove', label: 'Remove from these outputs' },
						{ id: 'toggle', label: 'Toggle these outputs' },
					],
				},
			],
			callback: async (action) => {
				const graphicId = resolveGraphicId(action.options.graphicId, SELECTED_PROJECT_GRAPHICS)
				const graphic = SELECTED_PROJECT_GRAPHICS.find((c) => c.id === graphicId)
				const selected = action.options.outputs || []
				const mode = action.options.mode || 'set'

				// Output one is the only one that defaults to on when unset.
				const isOn = (outputId) =>
					graphic?.[outputId] === undefined ? outputId === 'outputOne' : graphic[outputId] === true

				const body = {}
				for (const { id } of GRAPHIC_OUTPUTS) {
					const picked = selected.includes(id)

					if (mode === 'set') body[id] = picked
					else if (picked && mode === 'add') body[id] = true
					else if (picked && mode === 'remove') body[id] = false
					else if (picked && mode === 'toggle') body[id] = !isOn(id)
				}

				await sendHttpMessage(`graphic/${graphicId}/update`, body)
			},
		},
		showHideGraphicWithVariable: {
			name: 'Show/Hide graphic (using Text or Variable)',
			options: [
				{
					type: 'dropdown',
					label: 'Show/Hide',
					id: 'status',
					default: 'coming',
					choices: GRAPHIC_STATUS_TOGGLES,
				},
				{
					type: 'textinput',
					label: 'Graphic',
					id: 'graphicId',
					default: '',
					useVariables: true,
					tooltip: "A graphic's ID or label. Labels keep this working across projects.",
				},
			],
			callback: async (action) => {
				const graphicId = await self.parseVariablesInString(action.options.graphicId || '')
				sendHttpMessage(`graphic/${graphicId}/update`, {
					status: action.options.status,
				})
			},
		},
		updateContentLowerThird: {
			name: 'Update content - Lower third',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'lower_third').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'textinput',
					label: 'Line one',
					id: 'line_one',
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'Line two',
					id: 'line_two',
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'Line three',
					id: 'line_three',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let l1 = await self.parseVariablesInString(action.options.line_one || '')
				let l2 = await self.parseVariablesInString(action.options.line_two || '')
				let l3 = await self.parseVariablesInString(action.options.line_three || '')
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					line_one: l1,
					line_two: l2,
					line_three: l3,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		updateContentLowerThirdAnimated: {
			name: 'Update content - Lower Third Animated',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'lower_third_animated').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Animation',
					id: 'animationName',
					default: 'reveal',
					choices: [
						{
							id: 'reveal',
							label: 'Reveal',
						},
						{
							id: 'unfold',
							label: 'Unfold',
						},
						{
							id: 'slide-out',
							label: 'Slide out',
						},
						{
							id: 'stretch',
							label: 'Stretch',
						},
					],
				},
				{
					type: 'textinput',
					label: 'Line one',
					id: 'line_one',
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'Line two',
					id: 'line_two',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let l1 = await self.parseVariablesInString(action.options.line_one || '')
				let l2 = await self.parseVariablesInString(action.options.line_two || '')

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					animationName: action.options.animationName,
					line_one: l1,
					line_two: l2,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		updateContentMessage: {
			name: 'Update content - Message',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'message').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'textinput',
					label: 'Message body',
					id: 'body',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let b = await self.parseVariablesInString(action.options.body || '')

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					body: b,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		updateContentTime: {
			name: 'Update content - Time',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'time').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Type',
					id: 'type',
					default: 'time_of_day',
					choices: [
						{
							id: 'time_of_day',
							label: 'Current time of day',
						},
						{
							id: 'to_time_of_day',
							label: 'To time of day',
						},
						{
							id: 'countdown',
							label: 'Count down',
						},
						{
							id: 'countup',
							label: 'Count up',
						},
					],
				},
				{
					type: 'textinput',
					label: 'Time (HH:MM:SS)',
					id: 'time',
					default: '00:01:00',
					useVariables: true,
					tooltip: 'HH:MM:SS, MM:SS, or a number of seconds. Accepts variables.',
				},
			],
			callback: async (action) => {
				const time = await self.parseVariablesInString(String(action.options.time ?? ''))

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {}
				let d = new Date()
				if (action.options.type === 'time_of_day') {
					body = {
						timerType: action.options.type,
					}

					return sendHttpMessage(cmd, body)
				}

				// The app stores duration as an HH:MM:SS string next to durationMS, so
				// normalise whatever was entered before sending it.
				const duration = durationToString(time)
				if (duration === null) {
					return self.log('warn', `Update content - Time: "${time}" is not a valid time.`)
				}
				const durationMS = durationToSeconds(time) * 1000

				if (action.options.type === 'to_time_of_day') {
					body = {
						timerType: action.options.type,
						endTime: duration,
						timeLeft: durationMS - d.getMilliseconds(),
					}
				} else if (action.options.type === 'countdown') {
					body = {
						timerType: action.options.type,
						duration,
						durationMS,
						timeLeft: durationMS,
					}
				} else if (action.options.type === 'countup') {
					body = {
						timerType: action.options.type,
						duration,
						durationMS,
						timeLeft: 0,
					}
				}

				sendHttpMessage(cmd, body)
			},
		},
		updateContentBigTimer: {
			name: 'Update content - Big Timer',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'big_time').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Shape',
					id: 'shape',
					default: 'circle',
					choices: [
						{
							id: 'circle',
							label: 'Circle',
						},
						{
							id: 'line',
							label: 'Line',
						},
						{
							id: 'mask',
							label: 'Mask',
						},
					],
				},
				{
					type: 'dropdown',
					label: 'Type',
					id: 'type',
					default: 'countdown',
					choices: [
						{
							id: 'countdown',
							label: 'Count down',
						},
						{
							id: 'countup',
							label: 'Count up',
						},
					],
				},
				{
					type: 'textinput',
					label: 'Time (HH:MM:SS)',
					id: 'time',
					default: '00:01:00',
					useVariables: true,
					tooltip: 'HH:MM:SS, MM:SS, or a number of seconds. Accepts variables.',
				},
			],
			callback: async (action) => {
				const time = await self.parseVariablesInString(String(action.options.time ?? ''))

				const duration = durationToString(time)
				if (duration === null) {
					return self.log('warn', `Update content - Big Timer: "${time}" is not a valid time.`)
				}
				const durationMS = durationToSeconds(time) * 1000

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {}
				if (action.options.type === 'countdown') {
					body = {
						shape: action.options.shape,
						timerType: action.options.type,
						duration,
						durationMS,
						timeLeft: durationMS,
					}
				} else if (action.options.type === 'countup') {
					body = {
						shape: action.options.shape,
						timerType: action.options.type,
						duration,
						durationMS,
						timeLeft: 0,
					}
				}

				sendHttpMessage(cmd, body)
			},
		},
		updateContentImage: {
			name: 'Update content - Image',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'image').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'textinput',
					label: 'Name',
					id: 'imageName',
				},
				{
					type: 'dropdown',
					label: 'Image',
					id: 'imageFilename',
					choices: [
						...SELECTED_PROJECT_MEDIA.map((img) => {
							return {
								id: img.filename,
								label: img.originalname,
							}
						}),
					],
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					name: action.options.image_name,
					filename: `${action.options.imageFilename}`,
				}

				sendHttpMessage(cmd, body)
			},
		},
		updateContentTicker: {
			name: 'Update content - Ticker',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'ticker').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'textinput',
					label: 'Title',
					id: 'title',
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'Items (Use | to split items)',
					id: 'items',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let t = await self.parseVariablesInString(action.options.title || '')
				let items = await self.parseVariablesInString(action.options.items || '')

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					title: t,
					items: items.split('|').map((item, i) => {
						return {
							title: `Item ${i + 1}`,
							body: item,
						}
					}),
				}

				await sendHttpMessage(cmd, body)
			},
		},
		updateContentWebpage: {
			name: 'Update content - Webpage',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'webpage').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'textinput',
					label: 'Name',
					id: 'name',
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'URL',
					id: 'url',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let name = await self.parseVariablesInString(action.options.name || '')
				let url = await self.parseVariablesInString(action.options.url || '')

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					name: name,
					url: url,
				}

				await sendHttpMessage(cmd, body)
			},
		},
		refreshWebpage: {
			name: 'Refresh Webpage',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'webpage').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					refreshCount: new Date().getTime(),
				}

				await sendHttpMessage(cmd, body)
			},
		},
		updateContentUtilityLargeText: {
			name: 'Update content - Large Text (Utility)',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'utility_large_text').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'textinput',
					label: 'Text',
					id: 'text',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let t = await self.parseVariablesInString(action.options.text || '')

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					text: t,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		speakerTimerRun: {
			name: 'Run/Resume - Timer',
			description: 'Speaker timers, countdowns, count ups and timer elements in Build graphics.',
			options: [timerGraphicOption(), timerItemOption],
			callback: async (action) => {
				await sendHttpMessage(await timerCommand(action, 'run'))
			},
		},
		speakerTimerReset: {
			name: 'Reset - Timer',
			description: 'Speaker timers, countdowns, count ups and timer elements in Build graphics.',
			options: [timerGraphicOption(), timerItemOption],
			callback: async (action) => {
				await sendHttpMessage(await timerCommand(action, 'reset'))
			},
		},
		speakerTimerPause: {
			name: 'Pause - Timer',
			description: 'Speaker timers, countdowns, count ups and timer elements in Build graphics.',
			options: [timerGraphicOption(), timerItemOption],
			callback: async (action) => {
				await sendHttpMessage(await timerCommand(action, 'pause'))
			},
		},
		speakerTimerJump: {
			name: 'Add/Remove time - Timer',
			description:
				'Speaker timers, countdowns, count ups, Time / Big Timer graphics and timer elements in Build graphics. Time / Big Timer and Build need H2R Graphics 3.5 or later.',
			options: [
				timerGraphicOption({ legacy: true }),
				timerItemOption,
				{
					type: 'textinput',
					label: 'Amount in seconds (+/-)',
					id: 'amount',
					default: '10',
					required: true,
					useVariables: true,
				},
			],
			callback: async (action) => {
				// parseVariablesInString expects a string, and older versions of this action
				// stored `amount` as a number, so coerce before parsing.
				let t = await self.parseVariablesInString(String(action.options.amount ?? '0'))

				const seconds = parseInt(t, 10)
				if (isNaN(seconds)) {
					return self.log('warn', `Add/Remove time: "${t}" is not a valid number of seconds.`)
				}

				await sendHttpMessage(await timerCommand(action, `jump/${seconds}`))
			},
		},
		speakerTimerDuration: {
			name: 'Set duration - Timer',
			description:
				'Speaker timers, countdowns, count ups, Time / Big Timer graphics and timer elements in Build graphics. Time / Big Timer and Build need H2R Graphics 3.5 or later. For a count up this sets where it starts counting from.',
			options: [
				timerGraphicOption({ legacy: true }),
				timerItemOption,
				{
					type: 'textinput',
					label: 'Time (HH:MM:SS)',
					id: 'time',
					default: '00:01:00',
					useVariables: true,
					tooltip: 'HH:MM:SS, MM:SS, or a number of seconds. Accepts variables.',
				},
			],
			callback: async (action) => {
				let t = await self.parseVariablesInString(String(action.options.time ?? '00:00:00'))

				const seconds = durationToSeconds(t)
				if (seconds === null) {
					return self.log('warn', `Set duration - Timer: "${t}" is not a valid duration.`)
				}

				await sendHttpMessage(await timerCommand(action, `duration/${seconds}`))
			},
		},
		speakerTimerSetMessage: {
			name: 'Speaker Timer - Set Message to speaker',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'utility_speaker_timer').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'textinput',
					label: 'Message',
					id: 'body',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let b = await self.parseVariablesInString(action.options.body || '')

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					speakerMessage: b,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		speakerTimerToggleMessage: {
			name: 'Speaker Timer - Show/Hide message to speaker',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'utility_speaker_timer').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Show/Hide',
					id: 'status',
					default: 'true',
					choices: [
						{ id: true, label: 'Show' },
						{ id: false, label: 'Hide' },
					],
				},
			],
			callback: async (action) => {
				let choice = action.options.status

				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					showSpeakerMessage: String(choice) === 'true' ? true : false,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		updateContentScoreTotal: {
			name: 'Update content - Score - Total',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'score').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Team number',
					id: 'team',
					default: '1',
					choices: SCORE_TEAM_CHOICES,
				},
				{
					type: 'dropdown',
					label: 'Level number',
					id: 'level',
					default: '1',
					choices: [
						{ id: '1', label: '1' },
						{ id: '2', label: '2' },
						{ id: '3', label: '3' },
						{ id: '4', label: '4' },
						{ id: '5', label: '5' },
						{ id: '6', label: '6' },
					],
				},
				{
					type: 'dropdown',
					label: 'Type',
					id: 'type',
					default: 'set',
					choices: [
						{ id: 'set', label: 'Set score' },
						{ id: 'up', label: 'Increment up' },
						{ id: 'down', label: 'Decrement down' },
					],
				},
				{
					type: 'number',
					label: 'Amount',
					id: 'amount',
					min: -1000,
					max: 1000,
					default: 1,
					step: 1,
					required: true,
					range: false,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/updateScore/${action.options.team}/${action.options.level}/${action.options.type}/${action.options.amount}`

				sendHttpMessage(cmd)
			},
		},
		updateScoreActiveTeam: {
			name: 'Update content - Score - Active team',
			description: 'Highlight a team on a score graphic (e.g. who has possession). Needs H2R Graphics 3.5 or later.',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SCORE_GRAPHICS.length > 0 ? SCORE_GRAPHICS[0].id : '',
					choices: graphicChoices(SCORE_GRAPHICS),
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Active team',
					id: 'team',
					default: '1',
					choices: [{ id: 'none', label: 'None' }, ...SCORE_TEAM_CHOICES],
					allowCustom: true,
					tooltip: 'A team number (1, 2, ...) or "none" to clear. Accepts variables.',
				},
			],
			callback: async (action) => {
				const team = (await self.parseVariablesInString(String(action.options.team ?? ''))).trim().toLowerCase()

				if (team !== 'none' && !/^\d+$/.test(team)) {
					return self.log('warn', `Score - Active team: "${team}" should be a team number or "none".`)
				}

				await sendHttpMessage(`graphic/${action.options.graphicId}/activeTeam/${team}`)
			},
		},
		ografNextStep: {
			name: 'OGraf - Next step',
			description:
				"Play the next step of a multi-step OGraf graphic, like the rundown's Next button. The graphic must be on air. Needs H2R Graphics 3.5 or later.",
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: OGRAF_GRAPHICS.length > 0 ? OGRAF_GRAPHICS[0].id : '',
					choices: graphicChoices(OGRAF_GRAPHICS),
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
			],
			callback: async (action) => {
				const graphicId = resolveGraphicId(
					await self.parseVariablesInString(String(action.options.graphicId ?? '')),
					SELECTED_PROJECT_GRAPHICS,
				)
				const graphic = (self.SELECTED_PROJECT_GRAPHICS || []).find((c) => c.id === graphicId)
				if (!graphic) {
					return self.log('warn', `OGraf - Next step: graphic "${action.options.graphicId}" not found.`)
				}

				// Same rules as the rundown: steps only advance while the graphic is live, and
				// never past the last step the manifest declares (-1 means no limit).
				if (!['onair', 'cuedoff'].includes(graphic.status)) {
					return self.log('info', `OGraf - Next step: take "${graphic.name || graphicId}" on air to step through it.`)
				}
				const { step, steps } = ografStepInfo(graphic)
				if (steps > 0 && step >= steps - 1) {
					return self.log('info', `OGraf - Next step: "${graphic.name || graphicId}" is already on its last step.`)
				}

				await sendHttpMessage(`graphic/${graphicId}/update`, { ografStep: step + 1 })
			},
		},
		clearMapPins: {
			name: 'Clear pins on the Map graphic',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'map').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					removePinCount: new Date().getTime(),
				}

				await sendHttpMessage(cmd, body)
			},
		},
		updateGraphicPosition: {
			name: 'Update graphic position',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Position',
					id: 'position',
					default: 'mc',
					choices: [...GRAPHIC_POSITION_OPTIONS],
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					position: action.options.position,
				}
				sendHttpMessage(cmd, body)
			},
		},
		updateGraphicX: {
			name: 'Update graphic offset X',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'number',
					label: 'X (-100 to 100)',
					id: 'x',
					min: -100,
					max: 100,
					default: 0,
					step: 0.5,
					required: true,
					range: false,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					offsetX: action.options.x,
				}
				sendHttpMessage(cmd, body)
			},
		},
		updateGraphicY: {
			name: 'Update graphic offset Y',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'number',
					label: 'Y (-100 to 100)',
					id: 'y',
					min: -100,
					max: 100,
					default: 0,
					step: 0.5,
					required: true,
					range: false,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					offsetY: action.options.y,
				}
				sendHttpMessage(cmd, body)
			},
		},
		updateGraphicXY: {
			name: 'Update graphic offset X & Y',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'number',
					label: 'X (-100 to 100)',
					id: 'x',
					min: -100,
					max: 100,
					default: 0,
					step: 0.5,
					required: true,
					range: false,
				},
				{
					type: 'number',
					label: 'Y (-100 to 100)',
					id: 'y',
					min: -100,
					max: 100,
					default: 0,
					step: 0.5,
					required: true,
					range: false,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					offsetX: action.options.x,
					offsetY: action.options.y,
				}

				sendHttpMessage(cmd, body)
			},
		},
		updateGraphicScale: {
			name: 'Update graphic scale',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'number',
					label: 'Scale (1 to 500)',
					id: 'scale',
					min: 1,
					max: 500,
					default: 100,
					step: 0.5,
					required: true,
					range: false,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					scale: action.options.scale,
				}

				sendHttpMessage(cmd, body)
			},
		},
		updateGraphicTheme: {
			name: 'Update graphic theme',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Theme',
					id: 'theme',
					choices: [
						...Object.entries(SELECTED_PROJECT_THEMES).map(([id, theme]) => {
							return {
								id,
								label: theme.name,
							}
						}),
					],
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					theme: action.options.theme,
				}
				sendHttpMessage(cmd, body)
			},
		},
		setTextVariable: {
			name: 'Set text variable',
			options: [
				{
					type: 'dropdown',
					label: 'Text variable',
					id: 'variable',
					default: DEFAULT_TEXT_VARIABLES[0],
					choices: TEXT_VARIABLE_CHOICES,
					allowCustom: true,
				},
				{
					type: 'textinput',
					label: 'Text',
					id: 'text',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let cmd = `updateVariableText/${action.options.variable}`
				let body = {
					text: await self.parseVariablesInString(action.options.text || ''),
				}
				// const graphicId = await self.parseVariablesInString(action.options.graphicId || '')
				// sendHttpMessage(`graphic/${graphicId}/update`, {
				// 	status: action.options.status,
				// })

				sendHttpMessage(cmd, body)
			},
		},
		addVariableListItem: {
			name: 'Variable List - Add item',
			options: [
				{
					type: 'textinput',
					label: 'List',
					id: 'listId',
					default: 1,
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'Column 1',
					id: 'colOne',
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'Column 2',
					id: 'colTwo',
					useVariables: true,
				},
				{
					type: 'textinput',
					label: 'Column 3',
					id: 'colThree',
					useVariables: true,
				},
			],
			callback: async (action) => {
				let var1 = await self.parseVariablesInString(action.options.colOne || '')
				let var2 = await self.parseVariablesInString(action.options.colTwo || '')
				let var3 = await self.parseVariablesInString(action.options.colThree || '')

				const listId = await self.parseVariablesInString(action.options.listId || 1)

				let cmd = `updateVariableList/${parseInt(listId)}/addRow`
				let body = {
					row: [{ value: var1 }, { value: var2 }, { value: var3 }],
				}

				sendHttpMessage(cmd, body)
			},
		},
		addVariableSelectRow: {
			name: 'Variable List - Select row',
			options: [
				{
					type: 'textinput',
					label: 'List',
					id: 'listId',
					default: 1,
					useVariables: true,
				},
				{
					type: 'dropdown',
					label: 'Next/Previous/Number',
					id: 'nextPreviousNumber',
					default: 'next',
					choices: [
						{
							id: 'next',
							label: 'Next',
						},
						{
							id: 'previous',
							label: 'Previous',
						},
						{
							id: 'number',
							label: 'Number',
						},
					],
				},
				{
					type: 'textinput',
					label: 'Row number',
					id: 'number',
					default: '1',
					required: true,
					useVariables: true,
					isVisible: (values) => values.nextPreviousNumber === 'number',
				},
			],
			callback: async (action) => {
				let cmd
				const listId = await self.parseVariablesInString(action.options.listId || 1)
				const number = await self.parseVariablesInString(action.options.number || 1)
				if (action.options.nextPreviousNumber === 'next' || action.options.nextPreviousNumber === 'previous') {
					cmd = `updateVariableList/${parseInt(listId)}/selectRow/${action.options.nextPreviousNumber}`
				} else {
					cmd = `updateVariableList/${parseInt(listId)}/selectRow/${parseInt(number)}`
				}

				sendHttpMessage(cmd)
			},
		},
		setTransitionOverride: {
			name: 'Set Transition Override',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Next/Previous/Number',
					id: 'override',
					default: 'use-theme',
					choices: [
						{
							label: 'Use theme transition (default)',
							id: 'use-theme',
						},
						{
							label: 'None',
							id: 'none',
						},
						{
							label: 'Fade',
							id: 'fade',
						},
						{
							label: 'Slide',
							id: 'slide',
						},
						{
							label: 'Slide & Fade',
							id: 'slide_fade',
						},
						{
							label: 'Scale',
							id: 'scale',
						},
						{
							label: 'Scale & Fade',
							id: 'scale_fade',
						},
						{
							label: 'Blur & Fade',
							id: 'blur_fade',
						},
					],
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					transition: action.options.override,
				}

				await sendHttpMessage(cmd, body)
			},
		},
		updateBuildText: {
			name: 'Update content - Build',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: BUILD_GRAPHICS.length > 0 ? BUILD_GRAPHICS[0].id : '',
					choices: BUILD_GRAPHICS.map((c) => {
						const { id, label } = graphicToReadableLabel(c)

						return {
							id,
							label,
						}
					}),
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				// Every Build graphic contributes its own text items, shown only when that
				// graphic is selected - the same approach as the Custom HTML action.
				...BUILD_GRAPHICS.map((c) =>
					buildTextItems(c).map(([itemId, item]) => ({
						type: 'textinput',
						label: item._id || itemId,
						id: `${c.id}__${itemId}`,
						default: c[itemId] ?? item.default ?? '',
						useVariables: true,
						isVisibleData: c.id,
						isVisible: (values, data) => values['graphicId'] == data,
					})),
				).flat(),
			],
			callback: async (action) => {
				const graphicId = resolveGraphicId(action.options.graphicId, SELECTED_PROJECT_GRAPHICS)
				const graphic = SELECTED_PROJECT_GRAPHICS.find((c) => c.id === graphicId)
				const textItems = buildTextItems(graphic)

				if (textItems.length === 0) {
					return self.log('warn', `Build graphic (${action.options.graphicId}) has no text items.`)
				}

				// The app stores each text item's value flat on the cue, keyed by item id.
				const body = {}
				for (const [itemId] of textItems) {
					const value = action.options[`${graphic.id}__${itemId}`]
					if (value === undefined) continue

					body[itemId] = await self.parseVariablesInString(value)
				}

				await sendHttpMessage(`graphic/${graphic.id}/update`, body)
			},
		},
		buildLayerVisibility: {
			name: 'Build - Show/Hide layer',
			description:
				'Show, hide or toggle a layer of a Build graphic. On air, the layer plays its own in or out animation. Needs H2R Graphics 3.6.',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: BUILD_GRAPHICS.length > 0 ? BUILD_GRAPHICS[0].id : '',
					choices: BUILD_GRAPHICS.map((c) => {
						const { id, label } = graphicToReadableLabel(c)
						return { id, label }
					}),
					allowCustom: true,
					useVariables: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's ID, label or a variable.",
				},
				...buildLayerOptions(
					BUILD_GRAPHICS,
					'Pick a layer, or enter its ID as set in the builder. Give several layers the same ID to show and hide them together.',
				),
				{
					type: 'dropdown',
					label: 'Show/Hide',
					id: 'visibility',
					default: 'toggle',
					choices: [
						{ id: 'show', label: 'Show' },
						{ id: 'hide', label: 'Hide' },
						{ id: 'toggle', label: 'Toggle' },
					],
				},
			],
			callback: async (action) => {
				const graphicId = (await self.parseVariablesInString(String(action.options.graphicId ?? ''))).trim()
				const layer = (await self.parseVariablesInString(String(chosenBuildLayer(action.options)))).trim()
				if (!graphicId || !layer) return self.log('warn', 'Build - Show/Hide layer needs a graphic and a layer.')

				await sendHttpMessage(
					`graphic/${encodeURIComponent(graphicId)}/item/${encodeURIComponent(layer)}/${action.options.visibility}`,
				)
			},
		},
		updateCustomHtmlTemplate: {
			name: 'Update content - Custom HTML',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					default: SELECTED_PROJECT_GRAPHICS.length > 0 ? SELECTED_PROJECT_GRAPHICS[0].id : '',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'custom_html').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				// Option ids are namespaced per graphic. Property names come from each
				// template's GDD, so two graphics can easily share one (e.g. "_text"), and
				// Companion keeps a single flat value per option id - without the prefix
				// they'd overwrite each other.
				...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'custom_html' && c.template?.properties)
					.map((c) => {
						return Object.entries(c.template.properties).map(([key, _d]) => {
							return {
								type: 'textinput',
								label: _d.label || key,
								id: `${c.id}__${key}`,
								tooltip: _d.description,
								default: c.data?.[key] ?? _d.default,
								useVariables: true,
								isVisibleData: c.id,
								isVisible: (values, data) => values['graphicId'] == data,
							}
						})
					})
					.flat(),
			],
			callback: async (action) => {
				const graphicId = resolveGraphicId(action.options.graphicId, SELECTED_PROJECT_GRAPHICS)
				const graphic = SELECTED_PROJECT_GRAPHICS.find((c) => c.id === graphicId)
				const properties = graphic?.template?.properties

				if (!properties) {
					self.log('warn', `Custom HTML graphic (${action.options.graphicId}) has no template properties.`)
					return
				}

				// Only send the properties belonging to the selected graphic - every custom HTML
				// graphic contributes its own namespaced options to this action.
				// The app merges the update shallowly, so `data` is replaced wholesale - spread
				// the existing values first to avoid clearing properties left blank here.
				const data = { ...graphic.data }
				for (const key of Object.keys(properties)) {
					const value = action.options[`${graphic.id}__${key}`]
					if (value === undefined) continue

					data[key] = await self.parseVariablesInString(value)
				}

				let cmd = `graphic/${graphic.id}/update`
				let body = {
					data,
				}

				await sendHttpMessage(cmd, body)
			},
		},
		googleSheetSelectRow: {
			name: 'Google Sheet - Select Row',
			options: [
				{
					type: 'dropdown',
					label: 'Sheet',
					id: 'sheetInternalId',
					default: GOOGLE_SHEET_CHOICES.length > 0 ? GOOGLE_SHEET_CHOICES[0].id : '',
					choices: GOOGLE_SHEET_CHOICES,
					allowCustom: true,
					tooltip: 'Pick a sheet, or enter a tab name, sheet ID or variable to select one at runtime.',
				},
				{
					type: 'dropdown',
					label: 'Next/Previous/Number',
					id: 'nextPreviousNumber',
					default: 'next',
					choices: [
						{
							id: 'next',
							label: 'Next',
						},
						{
							id: 'previous',
							label: 'Previous',
						},
						{
							id: 'number',
							label: 'Number',
						},
						{
							id: 'match',
							label: 'Match column value',
						},
					],
				},
				{
					type: 'textinput',
					label: 'Row number',
					id: 'selectedRow',
					default: '1',
					required: true,
					useVariables: true,
					isVisible: (values) => values.nextPreviousNumber === 'number',
				},
				{
					type: 'textinput',
					label: 'Column',
					id: 'matchColumn',
					tooltip: 'Column header to search, e.g. the column holding unique IDs. Spaces become underscores.',
					useVariables: true,
					isVisible: (values) => values.nextPreviousNumber === 'match',
				},
				{
					type: 'textinput',
					label: 'Value to match',
					id: 'matchValue',
					useVariables: true,
					isVisible: (values) => values.nextPreviousNumber === 'match',
				},
			],
			callback: async (action) => {
				const sheet = await resolveGoogleSheet(action.options.sheetInternalId)
				if (!sheet) return

				let selectedRow
				if (action.options.nextPreviousNumber === 'next' || action.options.nextPreviousNumber === 'previous') {
					selectedRow = action.options.nextPreviousNumber
				} else if (action.options.nextPreviousNumber === 'match') {
					// Find the row ourselves - the app only selects by index, so look the value up
					// in the sheet data we already hold and send the index it lives at.
					if (!sheet.data) {
						return self.log('warn', 'Google Sheet has no data yet. Refresh the sheet before matching a row.')
					}

					// Headers have their spaces replaced with underscores when the sheet is parsed.
					const column = (await self.parseVariablesInString(action.options.matchColumn || ''))
						.trim()
						.replace(/\s+/g, '_')
					const value = (await self.parseVariablesInString(action.options.matchValue || '')).trim()

					if (!column) return self.log('warn', 'Google Sheet - Select Row: no column given to match against.')

					const index = sheet.data.findIndex((row) => String(row?.[column] ?? '').trim() === value)

					if (index === -1) {
						return self.log('warn', `Google Sheet - Select Row: no row where "${column}" is "${value}".`)
					}

					selectedRow = index
				} else {
					selectedRow = await self.parseVariablesInString(action.options.selectedRow || '1')
				}
				let cmd = `googleSheet/selectRow/${sheet.sheetId}/${sheet.sheetTab}/${selectedRow}`
				await sendHttpMessage(cmd)
			},
		},
		googleSheetRefresh: {
			name: 'Google Sheet - Refresh sheet data',
			options: [
				{
					type: 'dropdown',
					label: 'Sheet',
					id: 'sheetInternalId',
					default: GOOGLE_SHEET_CHOICES.length > 0 ? GOOGLE_SHEET_CHOICES[0].id : '',
					choices: GOOGLE_SHEET_CHOICES,
					allowCustom: true,
					tooltip: 'Pick a sheet, or enter a tab name, sheet ID or variable to select one at runtime.',
				},
			],
			callback: async (action) => {
				const sheet = await resolveGoogleSheet(action.options.sheetInternalId)
				if (!sheet) return

				let cmd = `googleSheet/check/${sheet.sheetId}/${sheet.sheetTab}`
				await sendHttpMessage(cmd)
			},
		},
		telestratorSetTool: {
			name: 'Telestrator - Set tool',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'telestrator').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Tool',
					id: 'tool',
					default: 'pen',
					choices: [
						{ id: 'pen', label: 'Pen' },
						{ id: 'highlighter', label: 'Highlighter' },
						{ id: 'arrow', label: 'Arrow' },
						{ id: 'circle', label: 'Circle' },
						{ id: 'rectangle', label: 'Rectangle' },
						{ id: 'line', label: 'Line' },
						{ id: 'eraser', label: 'Eraser' },
					],
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					tool: action.options.tool,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		telestratorSetColor: {
			name: 'Telestrator - Set color',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'telestrator').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'dropdown',
					label: 'Color',
					id: 'color',
					default: '#ff0000',
					choices: [
						{ id: '#ff0000', label: 'Red' },
						{ id: '#ffff00', label: 'Yellow' },
						{ id: '#00ff00', label: 'Green' },
						{ id: '#00bfff', label: 'Light Blue' },
						{ id: '#0000ff', label: 'Blue' },
						{ id: '#ff00ff', label: 'Magenta' },
						{ id: '#ffffff', label: 'White' },
						{ id: '#000000', label: 'Black' },
					],
					allowCustom: true,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					brushColor: action.options.color,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		telestratorSetBrushSize: {
			name: 'Telestrator - Set brush size',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'telestrator').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'number',
					label: 'Brush size (1-20)',
					id: 'brushSize',
					min: 1,
					max: 20,
					default: 3,
					step: 1,
					required: true,
					range: false,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					brushSize: action.options.brushSize,
				}
				await sendHttpMessage(cmd, body)
			},
		},
		telestratorUndo: {
			name: 'Telestrator - Undo',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'telestrator').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/telestrator/undo`
				await sendHttpMessage(cmd)
			},
		},
		telestratorDelete: {
			name: 'Telestrator - Delete all',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'telestrator').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					strokes: [],
				}
				await sendHttpMessage(cmd, body)
			},
		},
		sendCustonHTTP: {
			name: 'Send custom HTTP',
			options: [
				{
					type: 'textinput',
					label: 'URI',
					id: 'uri',
				},
			],
			callback: async (action) => {
				let cmd = `${action.options.uri}`
				sendHttpMessage(cmd)
			},
		},
		progressUpdatePercent: {
			name: 'Progress - Set % complete',
			options: [
				{
					type: 'dropdown',
					label: 'Graphic',
					id: 'graphicId',
					choices: [
						...SELECTED_PROJECT_GRAPHICS.filter((c) => c.type === 'progress').map((c) => {
							const { id, label } = graphicToReadableLabel(c)

							return {
								id,
								label,
							}
						}),
					],
					allowCustom: true,
					minChoicesForSearch: 0,
					tooltip: "Pick a graphic, or enter a graphic's label to keep this working across projects.",
				},
				{
					type: 'number',
					label: '% Complete (0-100)',
					id: 'percent',
					min: 0,
					max: 100,
					default: 0,
					step: 1,
					required: true,
					range: false,
				},
			],
			callback: async (action) => {
				let cmd = `graphic/${action.options.graphicId}/update`
				let body = {
					percent: action.options.percent,
				}
				await sendHttpMessage(cmd, body)
			},
		},
	}
}
