// The roam-compaction worker facet: contributes the owner's saved compaction policy as the harness's `compaction` run
// setting, followed live from the server so a change reaches open sessions without a restart.

import { contribute, defineFacet, untilAborted } from "@earendil-works/pi-roam/v1";
import { WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { HarnessSettings, type RunSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { CompactionConfig, type CompactionPolicyValue } from "./contract.ts";
import { roamCompactionPlugin } from "./plugin.ts";

/** The run setting a saved policy gives: no field when none is saved (Durable's defaults apply). */
function runSettingsOf(policy: CompactionPolicyValue | null): RunSettings {
	return policy === null ? {} : { compaction: policy };
}

export default defineFacet((host) => {
	contribute(host, roamCompactionPlugin.id("run-settings"), (self) => {
		const runtime = self.registry(WorkerRuntime);
		const published = self.writable<RunSettings>({});
		self.contribute(HarnessSettings, published);
		self.onLive(async (ctx) => {
			const config = runtime.value.host.hold(CompactionConfig, {}, ctx);
			let watch: Awaited<ReturnType<typeof config.policy.watch>> | undefined;
			try {
				watch = await config.policy.watch(ctx);
				let last = "";
				const publish = (policy: CompactionPolicyValue | null) => {
					// Compose only on a real change: the watch may repeat a value while the reference rebinds.
					const key = JSON.stringify(policy);
					if (key === last) return;
					last = key;
					published.set(runSettingsOf(policy));
				};
				publish(watch.value);
				watch.start(async (call) => {
					if (call.kind === "value") publish(call.value);
				});
				await untilAborted(ctx);
			} finally {
				await watch?.stop();
				config.release();
			}
		});
	});
});
