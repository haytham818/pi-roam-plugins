// The plugin's texts people read: the compaction thresholds Settings part.

import { roamCompactionPlugin } from "./plugin.ts";

export const messages = roamCompactionPlugin.messages({
	en: {
		kindTitle: "Compaction",
		tickView: "Configure compaction thresholds",
		subtitle:
			"Thresholds for automatic context compaction. Changes apply to every session, including sessions already open, from the next request; a conversation's own compaction settings take precedence.",
		loading: "Loading compaction thresholds…",
		loadFailed: "Couldn't load the compaction thresholds.",
		notAvailable: "Compaction thresholds are not available here.",
		onlyOwners: "Only the Pi's owner can configure compaction thresholds.",
		enabled: "Automatic compaction",
		enabledLine:
			"Compact older context automatically at the threshold. When off, only a manual /compact or a context overflow compacts.",
		reserveTokens: "Reserve tokens",
		reserveTokensLine:
			"Room kept free for the answer: a request blocks to compact above context window minus this (default 16384).",
		backgroundTokens: "Background margin",
		backgroundTokensLine:
			"Start compacting in the background this far below the blocking threshold; 0 disables background compaction (default 32768).",
		keepRecentTokens: "Keep recent tokens",
		keepRecentTokensLine: "About how many tokens of the newest context a summary keeps verbatim (default 20000).",
		emptyPlaceholder: (value: number) => `Default ${value}`,
		invalidNumber: "Enter a non-negative whole number, or leave empty to use the default.",
		save: "Save",
		saving: "Saving…",
		saved: "Saved.",
		saveFailed: "Couldn't save the compaction thresholds.",
		reset: "Reset to defaults",
		resetting: "Resetting…",
		busy: "Another request is still running.",
	},
	"zh-Hans": {
		kindTitle: "压缩阈值",
		tickView: "配置压缩阈值",
		subtitle:
			"自动上下文压缩的阈值。修改对所有会话生效（包括已经打开的会话），从下一次请求起生效；单个对话自己的压缩设置优先。",
		loading: "正在加载压缩阈值…",
		loadFailed: "无法加载压缩阈值。",
		notAvailable: "此处无法查看压缩阈值。",
		onlyOwners: "只有 Pi 的所有者可以配置压缩阈值。",
		enabled: "自动压缩",
		enabledLine: "达到阈值时自动压缩较早的上下文。关闭后，只有手动 /compact 或上下文溢出时才会压缩。",
		reserveTokens: "预留 token",
		reserveTokensLine: "给回答预留的空间：上下文超过“上下文窗口减去此值”时，请求会先阻塞并压缩（默认 16384）。",
		backgroundTokens: "后台压缩提前量",
		backgroundTokensLine: "比阻塞阈值再低这么多 token 时开始在后台压缩；0 表示关闭后台压缩（默认 32768）。",
		keepRecentTokens: "保留最近 token",
		keepRecentTokensLine: "摘要时约保留多少 token 的最近上下文原样不动（默认 20000）。",
		emptyPlaceholder: (value: number) => `默认 ${value}`,
		invalidNumber: "请输入非负整数，留空表示使用默认值。",
		save: "保存",
		saving: "保存中…",
		saved: "已保存。",
		saveFailed: "无法保存压缩阈值。",
		reset: "恢复默认",
		resetting: "恢复中…",
		busy: "另一个请求仍在进行中。",
	},
});
