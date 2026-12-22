// The plugin's texts people read: the request form, its scopes and lifetimes, and refusals.

import { roamSecretsPlugin } from "./plugin.ts";

export const messages = roamSecretsPlugin.messages({
	en: {
		requestTitle: "Secret needed",
		requestFor: (name: string) => `Enter the secret “${name}”`,
		enter: "Enter secret…",
		value: "Secret value",
		valueHint: "The value goes straight to Pi's vault and is never shown here again.",
		valuePlaceholder: "Paste or type the secret",
		show: "Show",
		hide: "Hide",
		scope: "Remember for",
		scopeConversation: "This conversation",
		scopeProject: "This project",
		scopeGlobal: "Global",
		lifetime: "Forget after",
		lifetimeOnce: "Once used (burn after reading)",
		lifetime10m: "10 minutes",
		lifetime1d: "1 day",
		lifetime1mo: "1 month",
		lifetimeForever: "Forever",
		submit: "Save secret",
		submitting: "Saving…",
		decline: "Decline",
		valueRequired: "Enter a value.",
		answerFailed: "Couldn't save the secret. Try again.",
		notEligible: "You can't answer this request.",
		notOpen: "This request is no longer open.",
		expired: "This request expired.",
		noSecret: "No such secret is remembered here.",
		notPerson: "Only a signed-in person can enter a secret here.",
		notWorker: "Only this session's worker can read its secrets.",
		badRequest: "This is not a secret request.",
	},
});
