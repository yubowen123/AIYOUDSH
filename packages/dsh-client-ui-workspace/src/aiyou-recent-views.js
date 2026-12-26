/**
 * The 0.3 controller drops unretained views. Keep a small MRU of previously
 * opened sessions without limiting how many rows the sidebar can display.
 * Never acquire an unopened session solely because it is pinned or running.
 */
class AiyouRecentViews {
  constructor(sessions, workspaces, statuses, limit) {
    this.sessions = sessions;
    this.workspaces = workspaces;
    this.statuses = statuses;
    this.limit = limit;
    this.recent = new Set();
    this.refs = new Map();
  }

  start() {
    const unsubscribe = [this.sessions.list, this.workspaces.list, this.statuses, this.limit]
      .filter(source => typeof source?.subscribe === "function")
      .map(source => source.subscribe(() => this.sync()));
    return () => {
      this.closed = true;
      for (const stop of unsubscribe) stop();
      this.recent.clear();
      this.sync();
    };
  }

  show(id) {
    if (this.closed || id === this.active) return;
    if (this.active !== undefined) this.recent.add(this.active);
    this.active = id;
    this.recent.delete(id);
    this.sync();
  }

  select() {
    if (this.closed) return new Set();
    const { byId } = this.sessions.list.getSnapshot();
    const workspace = this.workspaces.list.getSnapshot();
    const archived = new Set(workspace.archivedSessionIds);
    const pinned = new Set(workspace.pinnedSessionIds);
    const status = this.statuses.getSnapshot();
    const value = this.limit?.getSnapshot?.() ?? this.limit;
    const budget = Number.isSafeInteger(value) && value >= 0 ? value : 10;
    const keep = new Set(), preferred = [], others = [];
    for (const id of this.recent) {
      const row = byId[id];
      if (!row || row.blank || archived.has(id)) continue;
      const live = status.get(id);
      if (row.running || row.retainedBy?.mainView > 0 || live?.running ||
          live?.pendingInteraction !== undefined || live?.completionUnread) {
        keep.add(id);
      } else {
        (pinned.has(id) ? preferred : others).push(id);
      }
    }
    // Pinned views also count toward the limit. Within each tier keep newest first.
    for (const id of preferred.reverse().concat(others.reverse()).slice(0, budget)) keep.add(id);
    return keep;
  }

  sync() {
    // Both retain and release can synchronously publish a new sessions.list.
    this.pending = true;
    if (this.updating) return;
    this.updating = true;
    try {
      while (this.pending) {
        this.pending = false;
        const keep = this.select();
        for (const id of this.recent) {
          if (!keep.has(id)) this.recent.delete(id);
          else if (!this.refs.has(id)) {
            try {
              const target = this.sessions.subagentAddress(id) ?? id;
              this.refs.set(id, this.sessions.retain(target, { source: "recentViews" }));
            } catch (error) {
              this.recent.delete(id);
              console.warn("Unable to retain previous workspace session", error);
            }
          }
        }
        for (const [id, ref] of this.refs) {
          if (this.recent.has(id)) continue;
          this.refs.delete(id);
          ref.release();
        }
      }
    } finally {
      this.updating = false;
    }
  }
}
