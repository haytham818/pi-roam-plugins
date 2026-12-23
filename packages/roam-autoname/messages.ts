// The plugin's texts people read: the settings part, the rail menu item and the failures shown in the menu.

import { roamAutoNamePlugin } from "./plugin.ts";

export const messages = roamAutoNamePlugin.messages({
	en: {
		kindTitle: "Auto rename",
		tickView: "Configure auto rename",
		autoRename: "Auto rename",
		subtitle:
			"The model used to name a conversation when a person sends its first message, and when Auto rename is chosen from the conversation's menu.",
		loading: "Loading auto rename settings…",
		loadFailed: "Couldn't load the auto rename settings.",
		notAvailable: "Auto rename settings are not available here.",
		onlyOwners: "Only the Pi's owner can configure auto rename.",
		modelsFailed: "Couldn't load the models available here.",
		saveFailed: "Couldn't save the auto rename settings.",
		busy: "Another request is still running.",
		noModel: "No model is configured for auto rename. Choose one in Pi Settings under Auto rename.",
		notReady: "The page is not ready to rename conversations yet.",
		modelUnavailable:
			"The configured model is not available here. Choose another one in Pi Settings under Auto rename.",
		providerConfigured:
			"Auto rename can't ask this model provider yet: it has a custom connection configuration. Choose a model from a provider without one.",
		modelFailed: (detail: string) => `The configured model didn't answer with a title: ${detail}`,
		emptyTitle: "The configured model returned an empty title.",
		renameFailed: "Couldn't rename this conversation.",
	},
	"zh-Hans": {
		kindTitle: "自动重命名",
		tickView: "配置自动重命名",
		autoRename: "自动重命名",
		subtitle: "用户发送第一条消息时，或从对话菜单选择“自动重命名”时，用来为对话生成标题的模型。",
		loading: "正在加载自动重命名设置…",
		loadFailed: "无法加载自动重命名设置。",
		notAvailable: "此处无法查看自动重命名设置。",
		onlyOwners: "只有 Pi 的所有者可以配置自动重命名。",
		modelsFailed: "无法加载此处可用的模型。",
		saveFailed: "无法保存自动重命名设置。",
		busy: "另一个请求仍在进行中。",
		noModel: "尚未为自动重命名配置模型。请在 Pi 设置的“自动重命名”中选择一个模型。",
		notReady: "页面尚未准备好重命名对话。",
		modelUnavailable: "配置的模型在此处不可用。请在 Pi 设置的“自动重命名”中换一个模型。",
		providerConfigured:
			"自动重命名暂时无法使用这个模型供应商：它带有自定义连接配置。请选择未自定义配置的供应商的模型。",
		modelFailed: (detail: string) => `配置的模型没有返回标题：${detail}`,
		emptyTitle: "配置的模型返回了空标题。",
		renameFailed: "无法重命名这个对话。",
	},
});
