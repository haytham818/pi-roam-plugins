// The conversation's dock with the task list's place above the composer (`TodosDock`, replacing `TranscriptDock`): the
// transcript's column and dock as the built-in draws them, and one element of ours at the dock's start that stands for
// the list. The element is empty until the composer's part fills it through the portal (`todos-panel.tsx`): with no
// list, or no session, it takes no room at all (`.place`).

import { namedContext } from "@earendil-works/pi-roam/v1/web";
import { TranscriptColumn, type TranscriptDockProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useContext, useState } from "react";
import { roamTodosPlugin } from "./plugin.ts";
import styles from "./todos.module.css";

/**
 * Where the dock puts the session's task list: the element above the composer, `undefined` before the dock mounted.
 * Named, as every context across plugins is: the dock that provides it and the composer's part that reads it are the
 * plugin's own two pieces of page code, whether one bundle or two.
 */
const TodoPlaceContext = namedContext<HTMLElement | undefined>(roamTodosPlugin.id("todo-place"), undefined);

/** The element above the composer the session's list is drawn into; `undefined` outside the dock or before it mounted. */
export function useTodoPlace(): HTMLElement | undefined {
	return useContext(TodoPlaceContext);
}

/** `TranscriptDock`'s implementation: `children` below the place the task list stands in. */
export function TodosDock({ children }: TranscriptDockProps) {
	const [place, setPlace] = useState<HTMLElement | undefined>(undefined);
	// One function for the dock's life: React calls a ref only when its element mounts or goes, never at each render.
	const placeRef = useCallback((element: HTMLDivElement | null) => setPlace(element ?? undefined), []);
	return (
		<TranscriptColumn>
			<div className={styles.dock} data-main-foot="">
				<TodoPlaceContext value={place}>
					<div className={styles.place} data-roam-todos-place="" ref={placeRef} />
					{children}
				</TodoPlaceContext>
			</div>
		</TranscriptColumn>
	);
}
