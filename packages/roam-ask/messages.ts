// The plugin's texts people read: the questionnaire's form and card. Prompts, tool names and tool output are never
// translated.

import { roamAskPlugin } from "./plugin.ts";

export const messages = roamAskPlugin.messages({
	en: {
		cardTitle: "Questions",
		submit: "Send answers",
		submitting: "Sending…",
		decline: "Decline",
		other: "Other…",
		otherPlaceholder: "Write your answer",
		optional: "optional",
		answerHeading: "Answer",
		noAnswer: "No answer",
		answerInvalid: "Answer the required questions first.",
		answerFailed: "Couldn't send the answers. Try again.",
		toolsTitle: "Ask tools",
		toolsNote:
			"Agents can ask people in the session one or more questions at once: written answers, a single choice or several, each with an optional own answer.",
		toolsHidden: "Disabled here: agents here and below get no ask tools.",
		toolAsk: "Ask questions",
		toolAskLine: "Asks one or more questions in a form and waits for the answers.",
		settingsTitle: "Ask",
		tickView: "Configure ask",
		subtitle:
			"Roam Ask asks people in the session several questions at once and waits for their answers. Blocking the built-in ask tool makes agents ask with Roam Ask only.",
		loading: "Loading ask settings…",
		loadFailed: "Couldn't load the ask settings.",
		notAvailable: "Ask settings are not available here.",
		onlyOwners: "Only the Pi's owner can configure ask.",
		blockBuiltinAsk: "Block Pi's built-in ask tool",
		blockBuiltinAskLine:
			"Agents ask with Roam Ask's tool only; calls to the built-in `pi__things__workspace__ask` are refused.",
	},
	"zh-Hans": {
		cardTitle: "提问",
		submit: "提交回答",
		submitting: "提交中…",
		decline: "拒绝",
		other: "其他…",
		otherPlaceholder: "输入你的回答",
		optional: "可选",
		answerHeading: "回答",
		noAnswer: "未回答",
		answerInvalid: "请先回答必填的问题。",
		answerFailed: "无法提交回答，请重试。",
		toolsTitle: "提问工具",
		toolsNote: "代理可以向会话中的人一次提出一个或多个问题：写作回答、单选或多选，每题都可选择填写自己的回答。",
		toolsHidden: "已在此停用：此处及以下的代理不会获得提问工具。",
		toolAsk: "提问",
		toolAskLine: "用表单一次提出一个或多个问题，并等待回答。",
		settingsTitle: "提问",
		tickView: "配置提问",
		subtitle: "Roam Ask 可以一次向会话中的人提出多个问题并等待回答。屏蔽内置 ask 工具后，代理只能用 Roam Ask 提问。",
		loading: "正在加载提问设置…",
		loadFailed: "无法加载提问设置。",
		notAvailable: "此处无法查看提问设置。",
		onlyOwners: "只有 Pi 的所有者可以配置提问。",
		blockBuiltinAsk: "屏蔽 Pi 自带的 ask 工具",
		blockBuiltinAskLine: "代理只能用 Roam Ask 的工具提问；调用内置的 `pi__things__workspace__ask` 会被拒绝。",
	},
});
