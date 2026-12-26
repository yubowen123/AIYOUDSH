		//#region lib/types/client/stores.js
		/**
		* The workspace browser's viewing store: the session-list grouping mode,
		* persisted across reloads. Module level exports the factory only (a
		* module-level handle would pin the store identity across plugin reloads);
		* register() receives the factory and the browser derives its PropsStore
		* share from the return type.
		*/
		/** Browser-local order account for the hierarchy-free flat Session list. */
		const FLAT_SESSION_ORDER_KEY = "__flat_session_order__";
		/** Copy read-only projections into the persisted mutable store representation. */
		function copySessionOrders(orders) {
			return Object.fromEntries(Object.entries(orders).map(([key, order]) => [key, [...order]]));
		}
		/**
		* Create the workspace browser viewing store handle.
		* @returns the store handle (spec + type + identity + factory in one).
		*/
		function createWorkspaceViewStore() {
			return (0, _deepseek_ai_dsh_client_store.defineStore)({
				init: () => ({
					groupBy: "workspace",
					orderBy: "updated",
					groupExpansion: {},
					sessionOrderByAccount: {},
					archivedFilter: "default",
                    aiyouView: "projects",
                    aiyouWorkspace: "*",
                    aiyouQuery: "",
                    aiyouAnnotations: {}
				}),
				persist: "dsh.workspace.view.v5",
				actions: {
                    setAiyouView: (d, view) => { d.aiyouView = view; },
                    setAiyouWorkspace: (d, workspaceId) => {
                        d.aiyouWorkspace = workspaceId;
                        if (workspaceId !== '*') d.groupExpansion[workspaceId === '__ungrouped__' ? '' : workspaceId] = true;
                    },
                    setAiyouQuery: (d, query) => { d.aiyouQuery = query; },
                    setAiyouAnnotation: (d, sessionId, annotation) => {
                        d.aiyouAnnotations ??= {};
                        d.aiyouAnnotations[sessionId] = aiyouSidebarAnnotation(annotation);
                    },
					setGroupBy: (d, mode) => {
						d.groupBy = mode;
					},
					setOrderBy: (d, mode, initialOrders) => {
						if (mode === d.orderBy) return;
						d.sessionOrderByAccount = mode === "manual" ? copySessionOrders(initialOrders) : {};
						d.orderBy = mode;
					},
					setGroupExpanded: (d, key, expanded) => {
						d.groupExpansion[key] = expanded;
					},
					retainAccountKeys: (d, workspaceKeys) => {
						const retained = new Set(workspaceKeys);
						d.groupExpansion = Object.fromEntries(Object.entries(d.groupExpansion).filter(([key]) => retained.has(key)));
						d.sessionOrderByAccount = Object.fromEntries(Object.entries(d.sessionOrderByAccount).filter(([key]) => retained.has(key)));
						delete d.sessionUpdatedAtByAccount;
					},
					syncSessionOrders: (d, orders) => {
						if (d.orderBy !== "manual") return;
						Object.assign(d.sessionOrderByAccount, copySessionOrders(orders));
					},
					setSessionOrder: (d, accountKey, order, initialOrders) => {
						if (d.orderBy === "updated") d.sessionOrderByAccount = copySessionOrders(initialOrders);
						else Object.assign(d.sessionOrderByAccount, copySessionOrders(initialOrders));
						d.orderBy = "manual";
						d.sessionOrderByAccount[accountKey] = [...order];
					},
					pinSessionOrder: (d, sessionId, accountKeys, source) => {
						const selected = new Set(accountKeys);
						d.sessionOrderByAccount = Object.fromEntries(Object.entries(source.members).map(([key, members]) => {
							const order = reconcileManualOrder(members, d.sessionOrderByAccount[key], source.summaries, source.rowState);
							return [key, selected.has(key) ? [sessionId, ...order.filter((id) => id !== sessionId)] : order];
						}));
					},
					placeForkOrder: (d, child, parent, keys, source) => {
						if (d.orderBy !== "manual") return;
						for (const key of keys) {
							const saved = d.sessionOrderByAccount[key];
							const members = source.members[key];
							if (!members || saved?.includes(child)) continue;
							const ordered = reconcileManualOrder(members, saved, source.summaries, source.rowState).filter(id => id !== child);
							const index = ordered.indexOf(parent);
							if (index < 0) continue;
							ordered.splice(index, 0, child);
							d.sessionOrderByAccount[key] = ordered;
						}
					},
					setArchivedFilter: (d, filter) => {
						d.archivedFilter = filter;
					}
				}
			});
		}
		//#endregion
