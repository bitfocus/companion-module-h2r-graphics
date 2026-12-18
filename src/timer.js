const intervalIdObj = {}

const toTimeString = (timeLeft, amount = 'full') => {
	let hours = Math.floor((timeLeft / (1000 * 60 * 60)) % 24) || 0
	let minutes = Math.floor((timeLeft / (1000 * 60)) % 60) || 0
	const seconds = Math.floor((timeLeft / 1000) % 60) || 0

	if (timeLeft <= 0) {
		hours++
		minutes++
	}

	if (amount == 'hh') return hours.toString().padStart(2, '0')
	if (amount == 'mm') return minutes.toString().padStart(2, '0')
	if (amount == 'ss') return seconds.toString().padStart(2, '0')

	const hoursString = `${timeLeft < 0 ? '-' : ''}${Math.abs(hours).toString().padStart(2, '0')}`
	const minutesString = `${Math.abs(minutes).toString().padStart(2, '0')}`
	const secondsString = `${Math.abs(seconds).toString().padStart(2, '0')}`

	return `${hoursString}:${minutesString}:${secondsString}`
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

	return setTimerVariables(instance, timerKey, timeLeft)
}

function setTimerVariables(instance, timerKey, timeLeft) {
	return instance.setVariableValues({
		[`graphic_${timerKey}_contents`]: `${toTimeString(timeLeft)}`,
		[`graphic_${timerKey}_hh`]: `${toTimeString(timeLeft, 'hh')}`,
		[`graphic_${timerKey}_mm`]: `${toTimeString(timeLeft, 'mm')}`,
		[`graphic_${timerKey}_ss`]: `${toTimeString(timeLeft, 'ss')}`,
	})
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

function calculateBuildTimer(item, timer = {}) {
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
		if ((item.onEnd ?? 'hold') === 'hold') ms = Math.max(0, ms)
	}

	return Number(ms) || 0
}

export function buildTimerValues(cue) {
	const values = {}
	for (const [itemId, item] of buildTimerElements(cue)) {
		const ms = calculateBuildTimer(item, cue.timers?.[itemId])
		values[`graphic_${cue.id}_${itemId}`] = toTimeString(ms)
		values[`graphic_${cue.id}_${itemId}_state`] = cue.timers?.[itemId]?.state || 'reset'
	}
	return values
}

// Ticks the variables once a second while any of the graphic's timers is running. The
// caller sets the initial values alongside the variable definitions.
export function startStopBuildTimers(instance, cue) {
	const timerKey = `${cue.id}__build`
	const anyRunning = buildTimerElements(cue).some(([itemId]) => cue.timers?.[itemId]?.state === 'running')

	clearInterval(intervalIdObj[timerKey])
	delete intervalIdObj[timerKey]

	if (anyRunning) {
		intervalIdObj[timerKey] = setInterval(() => instance.setVariableValues(buildTimerValues(cue)), 1000)
	}
}
