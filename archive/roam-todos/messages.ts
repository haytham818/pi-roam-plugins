// The plugin's texts people read: the task list above the composer. Prompts, tool names and tool output are never
// translated.

import { roamTodosPlugin } from "./plugin.ts";

export const messages = roamTodosPlugin.messages({
	en: {
		title: "Tasks",
		count: (done: number, total: number) => `${done}/${total}`,
		pending: "Not started",
		inProgress: "In progress",
		done: "Done",
		expand: "Show tasks",
		collapse: "Hide tasks",
		allDone: "All done",
	},
	"zh-Hans": {
		title: "待办事项",
		count: (done: number, total: number) => `${done}/${total}`,
		pending: "未开始",
		inProgress: "进行中",
		done: "已完成",
		expand: "展开待办事项",
		collapse: "收起待办事项",
		allDone: "全部完成",
	},
});
