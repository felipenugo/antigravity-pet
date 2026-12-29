import crypto from 'node:crypto';

/**
 * Interactive demo choreography kept separate from core bridge/state logic.
 */
export function createDemoController({
  getSession,
  createSession,
  pendingApprovals,
  summarizeTool,
  pushTool,
  touch,
  cue,
  onNotify,
  broadcast,
}) {
  const demoTimers = new Set();

  function clearDemo() {
    for (const t of demoTimers) clearTimeout(t);
    demoTimers.clear();
  }

  function later(ms, fn) {
    const t = setTimeout(() => {
      demoTimers.delete(t);
      fn();
    }, ms);
    t.unref?.();
    demoTimers.add(t);
  }

  function startDemo() {
    clearDemo();
    for (const [id, a] of pendingApprovals) {
      if (a.isDemo) {
        clearTimeout(a.timer);
        pendingApprovals.delete(id);
      }
    }
    const s = getSession('demo');
    Object.assign(s, createSession('demo'), {
      isDemo: true,
      title: 'Demo · Polish the floating pet',
      titleSource: 'antigravity',
      lastPrompt: 'Polish the floating pet and make sure the tests pass',
      model: 'gemini-demo',
      tokens: { input: 18200, output: 2400, cacheRead: 9100, total: 20600 },
      status: 'thinking',
      statusText: 'Thinking…',
      acknowledged: false,
      turnStartedAt: Date.now(),
    });
    touch(s);
    broadcast();

    later(1800, () => {
      const sum = summarizeTool('edit_file', { Path: 'src/renderer/pet/pet.js' });
      s.status = 'working';
      s.statusText = sum.label;
      s.currentTool = { name: 'edit_file', ...sum };
      pushTool(s, { id: 'demo-edit', name: 'edit_file', ...sum, status: 'done', at: Date.now() });
      touch(s);
      broadcast();
    });

    later(4200, () => {
      const args = { CommandLine: 'npm test', toolSummary: 'Run the test suite' };
      const sum = summarizeTool('run_command', args);
      const approvalId = `demo-${crypto.randomUUID().slice(0, 8)}`;
      s.status = 'approval';
      s.statusText = `Needs approval · ${sum.label}`;
      s.currentTool = { name: 'run_command', ...sum };
      pushTool(s, { id: 'demo-cmd', name: 'run_command', ...sum, status: 'pending', at: Date.now() });
      cue('approval');
      touch(s);
      onNotify({ type: 'approval', sessionId: s.id, title: s.title, text: sum.label });

      const finish = (denied) => {
        const t = s.recentTools.find((x) => x.id === 'demo-cmd');
        if (t) t.status = denied ? 'denied' : 'done';
        s.status = 'working';
        s.statusText = denied ? 'Skipping the tests' : 'Running the test suite';
        touch(s);
        broadcast();
        later(1600, () => {
          s.status = 'done';
          s.statusText = 'Done';
          s.currentTool = null;
          s.acknowledged = false;
          s.lastResponse = denied
            ? 'Understood — I **skipped** `npm test` as you asked.\n\n- Polished the bubble layout\n- Kept the pet calm while idle\n\nYou can approve or deny any tool right from the pet.'
            : 'All done! ✨\n\n- Polished the bubble layout\n- Kept the pet calm while idle\n- `npm test` → **all tests passed**\n\nApprove, deny or queue follow-ups right from the pet.';
          cue('done');
          touch(s);
          broadcast();
        });
      };

      const timer = setTimeout(() => {
        if (pendingApprovals.delete(approvalId)) finish(false);
      }, 60_000);
      timer.unref?.();
      pendingApprovals.set(approvalId, {
        id: approvalId,
        conversationId: s.id,
        toolName: 'run_command',
        args,
        ...sum,
        createdAt: Date.now(),
        isDemo: true,
        timer,
        resolve: (decision) => finish(decision.decision === 'deny'),
      });
      broadcast();
    });
  }

  return { startDemo, clearDemo };
}
