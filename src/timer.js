import { durationToSeconds } from './utils.js'

const intervalIdObj = {}

// HH:MM:SS, with a leading - once a countdown is over. Hours wrap at 24. The hh, mm
// and ss parts are unsigned. Works on the absolute value: rounding a negative time
// down would take a whole unit off it.
const toTimeString = (timeLeft, amount = 'full') => {
	const ms = Number(timeLeft) || 0
	const totalSeconds = Math.floor(Math.abs(ms) / 1000)
	const hh = (Math.floor(totalSeconds / 3600) % 24).toString().padStart(2, '0')
	const mm = (Math.floor(totalSeconds / 60) % 60).toString().padStart(2, '0')
	const ss = (totalSeconds % 60).toString().padStart(2, '0')

	if (amount == 'hh') return hh
	if (amount == 'mm') return mm
	if (amount == 'ss') return ss

	return `${ms <= -1000 ? '-' : ''}${hh}:${mm}:${ss}`
}
function calculateTimeLeft(timeCue) {
	const currentTime = new Date().getTime()
	let timeLeft

	if (['time_countup', 'big_time_countup'].includes(timeCue.type)) {
		timeLeft = currentTime - timeCue.startedAt
	} else if (['time_countdown', 'big_time_countdown', 'utility_speaker_timer'].includes(timeCue.type)) {
		timeLeft = timeCue.state === 'reset' ? Number.parseInt(timeCue.duration, 10) : timeCue.endAt - currentTime
	} else if (['time_to_tod', 'big_time_to_tod'].includes(timeCue.type)) {
		const t = new Date(timeCue?.endTime)?.getTime() || 0
		timeLeft = t - currentTime
	} else if (['video', 'audio'].includes(timeCue.type)) {
		const elapsedSeconds = (Date.now() - timeCue.playedAt) / 1000
		const actualCurrentTime = elapsedSeconds
		const clampedCurrentTime = Math.min(actualCurrentTime, parseFloat(timeCue.length))
		const remainingTime = Math.max(0, parseFloat(timeCue.length) - clampedCurrentTime)
		timeLeft = parseInt(remainingTime * 1000)
	}

	if (
		['time_countdown', 'big_time_countdown', 'big_time_to_tod', 'time_tod', 'utility_speaker_timer'].includes(
			timeCue.type,
		) &&
		timeCue.onEnd === 'hold'
	) {
		return Math.max(0, timeLeft)
	}
	return timeLeft
}

export function startStopTimer(instance, timerObj) {
	const timerKey = timerObj.id

	if (['paused', 'reset'].includes(timerObj.state)) return updateTimerDisplay(instance, timerObj, timerKey)

	clearInterval(intervalIdObj[timerKey])
	intervalIdObj[timerKey] = setInterval(() => {
		return updateTimerDisplay(instance, timerObj, timerKey)
	}, 1000)

	return updateTimerDisplay(instance, timerObj, timerKey)
}

function updateTimerDisplay(instance, timeCue, timerKey) {
	const timeLeft = calculateTimeLeft(timeCue)

	if (['paused', 'reset'].includes(timeCue.state)) {
		clearInterval(intervalIdObj[timerKey])
		delete intervalIdObj[timerKey]
	}

	return setTimerVariables(instance, timerKey, timeLeft, timeCue)
}

function setTimerVariables(instance, timerKey, timeLeft, timeCue) {
	return instance.setVariableValues({
		[`graphic_${timerKey}_contents`]: `${toTimeString(timeLeft)}`,
		[`graphic_${timerKey}_hh`]: `${toTimeString(timeLeft, 'hh')}`,
		[`graphic_${timerKey}_mm`]: `${toTimeString(timeLeft, 'mm')}`,
		[`graphic_${timerKey}_ss`]: `${toTimeString(timeLeft, 'ss')}`,
		...timerMsValues(timeCue, addedMsFor(instance, timerKey)),
		...(instance.ACTIVE_TIMER_ID === timerKey ? activeTimerValues(timeCue, addedMsFor(instance, timerKey)) : {}),
	})
}

// Timer values in milliseconds (H2R Graphics 3.x timers), for other modules that
// follow H2R timers, such as a speaker timer on a pixel clock. Plain whole numbers,
// rounded to the second because they update once a second. Remaining goes negative
// once a countdown runs over, and elapsed passes the duration, whatever the graphic's
// onEnd setting shows on screen. A timer with no duration (count up) has an empty
// string for duration and remaining.
//
// Countdowns keep the time left in endAt while running and in pausedTimeLeft while
// paused; endAt is stale then. The app doesn't record when a countdown started, so
// elapsed is duration minus remaining, with time added or removed since it was run
// counted into the duration (see trackAddedTime).

export const MS_TIMER_TYPES = [
	'time_countdown',
	'time_countup',
	'big_time_countdown',
	'big_time_countup',
	'utility_speaker_timer',
]

const COUNTUP_TYPES = ['time_countup', 'big_time_countup']

const TIMER_TYPE_NAMES = {
	time_countdown: 'Countdown timer',
	time_countup: 'Count up timer',
	big_time_countdown: 'Big countdown timer',
	big_time_countup: 'Big count up timer',
	utility_speaker_timer: 'Speaker timer',
}

const COUNTDOWN_TYPES = ['time_countdown', 'big_time_countdown', 'utility_speaker_timer']

// Time added to (or removed from) countdowns since they were run, in ms, by key: the
// graphic id, or <id>_<itemId> for a Build timer element.
//
// H2R adds time to a running countdown by moving its end (endAt), and to a paused
// Build timer element by changing pausedTimeLeft, but leaves the duration as it was
// set. Worked out from the duration alone, adding a minute would take a minute off
// elapsed. Instead the added time counts towards the duration, so elapsed stays the
// time actually run and the duration is the timer's new total.
//
// The module learns this by comparing each update with the last, so after the module
// restarts it starts again from 0. Running a running countdown again restarts it, which
// also moves endAt. Added time moves it by whole seconds (the app's jump takes
// seconds) and a restart almost never does, so any other move counts as a restart.
export function nextAddedMs(added = 0, previous, current) {
	if (!['running', 'paused'].includes(current?.state)) return 0
	if (previous?.state !== current.state) return added
	const field = current.state === 'running' ? 'endAt' : 'pausedTimeLeft'
	const shift = Number(current[field]) - Number(previous[field])
	if (!Number.isFinite(shift) || shift === 0) return added
	return shift % 1000 === 0 ? added + shift : 0
}

export function trackAddedTime(instance, cues = []) {
	const previous = instance.TIMER_SNAPSHOTS || {}
	const snapshots = {}
	const added = {}
	const observe = (key, timer) => {
		snapshots[key] = { state: timer?.state, endAt: timer?.endAt, pausedTimeLeft: timer?.pausedTimeLeft }
		added[key] = nextAddedMs(instance.TIMER_ADDED_MS?.[key], previous[key], timer)
	}
	for (const c of cues) {
		if (COUNTDOWN_TYPES.includes(c?.type)) observe(c.id, c)
		if (c?.type === 'build') {
			for (const [itemId, item] of buildTimerElements(c)) {
				if (item.mode !== 'countup') observe(`${c.id}_${itemId}`, c.timers?.[itemId])
			}
		}
	}
	instance.TIMER_SNAPSHOTS = snapshots
	instance.TIMER_ADDED_MS = added
}

const addedMsFor = (instance, key) => instance.TIMER_ADDED_MS?.[key] ?? 0

const toSecondMs = (ms) => Math.round(ms / 1000) * 1000 + 0
const numberOrNull = (value) => {
	const n = Number.parseInt(value, 10)
	return Number.isFinite(n) ? n : null
}

function countdownMs(cue, now) {
	const duration = numberOrNull(cue.duration)
	let remaining
	if (cue.state === 'running') remaining = Number(cue.endAt) - now
	else if (cue.state === 'paused') remaining = Number(cue.pausedTimeLeft) || 0
	else remaining = duration ?? 0
	if (!Number.isFinite(remaining)) remaining = 0
	return { duration, remaining }
}

function countupElapsedMs(cue, now) {
	let elapsed
	if (cue.state === 'running') elapsed = now - Number(cue.startedAt)
	else if (cue.state === 'paused') elapsed = Number(cue.pausedTimeElapsed) || 0
	else elapsed = (durationToSeconds(cue.startOffset) ?? 0) * 1000
	return Number.isFinite(elapsed) ? elapsed : 0
}

// { duration, elapsed, remaining } in ms (rounded), duration and remaining null
// when the timer has none. addedMs is time added since the countdown was run.
function timerMs(cue, addedMs = 0, now = Date.now()) {
	if (COUNTUP_TYPES.includes(cue.type)) {
		const elapsed = toSecondMs(countupElapsedMs(cue, now))
		// Big count up timers can have a duration that only sets how full the progress
		// ring is. Nothing stops there, but it's a total to measure against.
		const duration = cue.type === 'big_time_countup' ? numberOrNull(cue.duration) : null
		return duration > 0
			? { duration, elapsed, remaining: duration - elapsed }
			: { duration: null, elapsed, remaining: null }
	}
	const { duration: setDuration, remaining } = countdownMs(cue, now)
	const duration = setDuration === null ? null : setDuration + addedMs
	const rounded = toSecondMs(remaining)
	return { duration, elapsed: duration === null ? null : duration - rounded, remaining: rounded }
}

const blankIfNull = (value) => (value === null ? '' : value)

export function timerMsValues(cue, addedMs = 0) {
	if (!MS_TIMER_TYPES.includes(cue?.type)) return {}
	const { duration, elapsed, remaining } = timerMs(cue, addedMs)
	return {
		[`graphic_${cue.id}_duration_ms`]: blankIfNull(duration),
		[`graphic_${cue.id}_elapsed_ms`]: blankIfNull(elapsed),
		[`graphic_${cue.id}_remaining_ms`]: blankIfNull(remaining),
		[`graphic_${cue.id}_state`]: cue.state || 'reset',
	}
}

// Speaker timer colour changes, as time remaining in seconds: warning is the first
// colour change (warnOneTime), critical the second (warnTwoTime). Both are ms.
export function speakerTimerWarningValues(cue) {
	if (cue?.type !== 'utility_speaker_timer') return {}
	const seconds = (ms) => {
		const n = numberOrNull(ms)
		return n === null ? '' : Math.round(n / 1000)
	}
	return {
		[`graphic_${cue.id}_warning_s`]: seconds(cue.warnOneTime),
		[`graphic_${cue.id}_critical_s`]: seconds(cue.warnTwoTime),
	}
}

// "Current timer": the timer graphic on air (a running one first), else the one run
// last. Fixed variable names, so other modules' presets work without a graphic id.
// lastRunId is the module's memory of the last timer seen starting.
export function pickActiveTimer(cues = [], lastRunId = null) {
	const timers = cues.filter((c) => MS_TIMER_TYPES.includes(c?.type))
	const onAir = timers.filter((c) => ['coming', 'onair', 'going'].includes(c.status))
	const preferLastRun = (list) => list.find((c) => c.id === lastRunId) ?? list[0]
	return (
		preferLastRun(onAir.filter((c) => c.state === 'running')) ??
		preferLastRun(onAir) ??
		timers.find((c) => c.id === lastRunId) ??
		timers.find((c) => c.state === 'running') ??
		null
	)
}

export const ACTIVE_TIMER_VARIABLES = [
	{ variableId: 'active_timer_duration_ms', name: 'Current timer: Duration (ms)' },
	{ variableId: 'active_timer_elapsed_ms', name: 'Current timer: Elapsed (ms)' },
	{ variableId: 'active_timer_remaining_ms', name: 'Current timer: Remaining (ms, negative when over)' },
	{ variableId: 'active_timer_state', name: 'Current timer: State (running/paused/reset)' },
	{ variableId: 'active_timer_name', name: 'Current timer: Name' },
	{ variableId: 'active_timer_id', name: 'Current timer: Graphic ID' },
]

export function activeTimerValues(cue, addedMs = 0) {
	if (!cue) {
		return Object.fromEntries(ACTIVE_TIMER_VARIABLES.map(({ variableId }) => [variableId, '']))
	}
	const { duration, elapsed, remaining } = timerMs(cue, addedMs)
	return {
		active_timer_duration_ms: blankIfNull(duration),
		active_timer_elapsed_ms: blankIfNull(elapsed),
		active_timer_remaining_ms: blankIfNull(remaining),
		active_timer_state: cue.state || 'reset',
		active_timer_name: cue.label || TIMER_TYPE_NAMES[cue.type] || cue.id,
		active_timer_id: cue.id,
	}
}

// VIDEO and AUDIO graphics

function updateVideoAudioTimerDisplay(instance, timeCue, timerKey) {
	const timeLeft = calculateTimeLeft(timeCue)

	if (!timeCue.playing) {
		clearInterval(intervalIdObj[timerKey])
		delete intervalIdObj[timerKey]
	}

	return setVideoAudioVariables(instance, timerKey, timeLeft)
}

export function startStopVideoAudioTimer(instance, cue) {
	const timerKey = cue.id

	if (!cue.playing) return updateVideoAudioTimerDisplay(instance, cue, timerKey)

	clearInterval(intervalIdObj[timerKey])
	intervalIdObj[timerKey] = setInterval(() => {
		return updateVideoAudioTimerDisplay(instance, cue, timerKey)
	}, 1000)

	return updateVideoAudioTimerDisplay(instance, cue, timerKey)
}

function setVideoAudioVariables(instance, timerKey, timeLeft) {
	return instance.setVariableValues({
		[`graphic_${timerKey}_remaining`]: `${toTimeString(timeLeft)}`,
		[`graphic_${timerKey}_remaining_ms`]: Number.isFinite(timeLeft) ? toSecondMs(timeLeft) : '',
		[`graphic_${timerKey}_hh`]: `${toTimeString(timeLeft, 'hh')}`,
		[`graphic_${timerKey}_mm`]: `${toTimeString(timeLeft, 'mm')}`,
		[`graphic_${timerKey}_ss`]: `${toTimeString(timeLeft, 'ss')}`,
	})
}

// BUILD graphic timer elements (H2R Graphics 3.5+)
//
// The design lives on cue.items[itemId] (mode, duration, startOffset, onEnd) and the
// live state on cue.timers[itemId] ({ state, endAt | startedAt | pausedTimeLeft |
// pausedTimeElapsed }). A timer with no state yet hasn't been run, so it shows its
// starting value. Clock modes (time of day, to a time) have no state and are skipped.

export const buildTimerElements = (cue) =>
	Object.entries(cue?.items || {}).filter(
		([, item]) => item?.type === 'TIMER' && ['countdown', 'countup', undefined].includes(item.mode),
	)

// Unclamped: remaining goes negative past zero even when the element holds at zero.
function calculateBuildTimer(item, timer = {}, clamp = true) {
	const now = Date.now()
	const countup = item.mode === 'countup'
	let ms

	if (countup) {
		if (timer.state === 'running') ms = now - timer.startedAt
		else if (timer.state === 'paused') ms = timer.pausedTimeElapsed
		else ms = Number(item.startOffset) || 0
	} else {
		if (timer.state === 'running') ms = timer.endAt - now
		else if (timer.state === 'paused') ms = timer.pausedTimeLeft
		else ms = Number(item.duration) || 0
		// Build timers hold at zero unless set to run negative.
		if (clamp && (item.onEnd ?? 'hold') === 'hold') ms = Math.max(0, ms)
	}

	return Number(ms) || 0
}

// addedMs: time added by key, as from trackAddedTime.
export function buildTimerValues(cue, addedMs = {}) {
	const values = {}
	for (const [itemId, item] of buildTimerElements(cue)) {
		const ms = calculateBuildTimer(item, cue.timers?.[itemId])
		values[`graphic_${cue.id}_${itemId}`] = toTimeString(ms)
		values[`graphic_${cue.id}_${itemId}_state`] = cue.timers?.[itemId]?.state || 'reset'
		const added = addedMs[`${cue.id}_${itemId}`] ?? 0
		Object.assign(values, buildTimerMsValues(cue.id, itemId, item, cue.timers?.[itemId], added))
	}
	return values
}

function buildTimerMsValues(cueId, itemId, item, timer, addedMs = 0) {
	const key = `graphic_${cueId}_${itemId}`
	const ms = toSecondMs(calculateBuildTimer(item, timer, false))
	if (item.mode === 'countup') {
		return { [`${key}_duration_ms`]: '', [`${key}_elapsed_ms`]: ms, [`${key}_remaining_ms`]: '' }
	}
	const duration = (Number(item.duration) || 0) + addedMs
	return {
		[`${key}_duration_ms`]: duration,
		[`${key}_elapsed_ms`]: duration - ms,
		[`${key}_remaining_ms`]: ms,
	}
}

// Ticks the variables once a second while any of the graphic's timers is running. The
// caller sets the initial values alongside the variable definitions.
export function startStopBuildTimers(instance, cue) {
	const timerKey = `${cue.id}__build`
	const anyRunning = buildTimerElements(cue).some(([itemId]) => cue.timers?.[itemId]?.state === 'running')

	clearInterval(intervalIdObj[timerKey])
	delete intervalIdObj[timerKey]

	if (anyRunning) {
		intervalIdObj[timerKey] = setInterval(
			() => instance.setVariableValues(buildTimerValues(cue, instance.TIMER_ADDED_MS)),
			1000,
		)
	}
}
