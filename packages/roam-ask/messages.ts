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
	},
});
