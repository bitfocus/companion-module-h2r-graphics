export const upgrade = [
	function (_context, _props) {
		// This is a placeholder than now cannot be used/removed
		return {
			updatedConfig: null,
			updatedActions: [],
			updatedFeedbacks: [],
		}
	},
	function (_context, props) {
		// The hidden "Row number" field on the select row actions had no default. Companion skips
		// actions with an empty required field even when it's hidden, so Next/Previous/Match never
		// ran until the user picked "Number" and typed a value. Fill it in for existing actions.
		const rowFields = {
			googleSheetSelectRow: 'selectedRow',
			addVariableSelectRow: 'number',
		}
		const updatedActions = []

		for (const action of props.actions) {
			const field = rowFields[action.actionId]
			if (!field) continue

			const value = action.options[field]
			if (value === undefined || value === null || value === '') {
				action.options[field] = '1'
				updatedActions.push(action)
			}
		}

		return {
			updatedConfig: null,
			updatedActions,
			updatedFeedbacks: [],
		}
	},
]
