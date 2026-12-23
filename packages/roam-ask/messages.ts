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
	},
});
