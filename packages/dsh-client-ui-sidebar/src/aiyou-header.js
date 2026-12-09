        /** Utilities mount in the native Session header's right-side list slot. */
        function AiyouConversationHeaderTools({ sessionId, openFeature, retireRemovedTabs }) {
            react.useEffect(() => { retireRemovedTabs?.(sessionId); }, [sessionId, retireRemovedTabs]);
            return react.createElement('div', { className: 'aiyou-header-tools', 'aria-label': '对话工具' },
                react.createElement(AiyouScreenshotButton),
                ...AIYOU_FEATURES.filter(row => row.placement === 'header').map(feature =>
                    react.createElement('button', { key: feature.id, type: 'button', className: 'aiyou-header-tool',
                        'aria-label': feature.label, title: feature.label, disabled: !sessionId,
                        'data-aiyou-header-action': feature.id,
                        onClick: () => openFeature(feature.id, sessionId),
                    }, react.createElement(AiyouShortcutIcon, { id: feature.id }))));
        }
        async function requestAiyouScreenshot() {
            try {
                const response = await fetch('/aiyoucodex-dsh/screenshot', {
                    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
                });
                const result = await response.json();
                if (response.ok && result?.ok === true) return '';
                if (result?.error) return result.error;
            } catch {}
            return '无法打开系统截图工具。';
        }
        function installAiyouScreenshotShortcut(ctx) {
            ctx.effect(() => ctx.shortcuts.register({
                id: 'aiyou.screenshot',
                label: () => '截图并复制',
                aliases: ['screenshot', 'screen capture'],
                defaults: {},
                regions: ['page', 'editable'],
                modals: [],
                resolve: () => ({
                    status: 'handled',
                    run: async () => {
                        const message = await requestAiyouScreenshot();
                        if (message) AIYOU_NAV_NOTICE.set({ message, activeId: null });
                    },
                }),
            }), 'aiyou: screenshot shortcut');
        }
        function AiyouScreenshotButton() {
            const [pending, setPending] = react.useState(false);
            const [error, setError] = react.useState('');
            async function capture() {
                setError('');
                setPending(true);
                try {
                    const message = await requestAiyouScreenshot();
                    if (message) setError(message);
                } finally {
                    setPending(false);
                }
            }
            return react.createElement(react.Fragment, null,
                react.createElement('button', {
                    type: 'button', className: 'aiyou-header-tool', disabled: pending,
                    'aria-label': '截图', title: '截图并复制', 'data-aiyou-header-action': 'screenshot', onClick: capture,
                }, react.createElement(AiyouShortcutIcon, { id: 'screenshot' })),
                error && react.createElement('span', { className: 'aiyou-header-capture-message', role: 'alert' }, error));
        }
        function installAiyouHeaderTools(ctx) {
            ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
                name: 'conversation.session.header.utilities', id: 'aiyou-conversation-tools', order: 10,
                inject: () => ({ retireRemovedTabs: sessionId => retireRemovedAiyouTabs(ctx, sessionId), openFeature: (id, sessionId) => {
                    try { openAiyouFeature(ctx, id, { sessionId }, { toggle: true }); }
                    catch (error) { AIYOU_NAV_NOTICE.set({ message: error.message, activeId: null }); }
                } }),
            }, AiyouConversationHeaderTools));
        }

        /** Remove only the retired diagnostic page from the on-screen Session.
         * The official controller persists the tab close; no conversation is edited. */
        function retireRemovedAiyouTabs(ctx, sessionId) {
            if (!sessionId || currentAiyouSession(ctx)?.id !== sessionId) return;
            const sidebar = ctx.get('sidebarRight');
            for (const tab of sidebar.openTabs?.getSnapshot?.() ?? [])
                if (tab.sessionId === sessionId && tab.kind === 'aiyoucodex-claude-code') sidebar.close(tab.tabId);
        }
