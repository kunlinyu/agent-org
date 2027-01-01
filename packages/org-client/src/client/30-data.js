    // 展平编队树 → 节点列表（含 sessionId）。
    function flattenTree(node, out = []) {
      if (!node) return out;
      out.push(node);
      for (const c of node.children || []) flattenTree(c, out);
      return out;
    }

    // 读 org-core 的 Host→Client 面板投影（connection.rpc；纯内存）。
    // 投影每次由 Host 从项目 git 原文件现算；不落盘。返回 null = 本次读取失败（保留上一次结果）。
    async function readPanel(connection, sessionId, signal) {
      try {
        const res = await connection.rpc.call('/agent-org', 'panel', { sessionId }, signal);
        if (!res || res.ok !== true || !res.value) return null;
        const view = res.value;
        if (!view.project) return { project: false };
        if (!view.ready) return { project: true, ready: false, error: view.error || '' };
        const oldestMs = typeof view.oldestWaitMs === 'number' ? view.oldestWaitMs : null;
        return {
          project: true,
          ready: true,
          silenced: view.silenced === true,
          tree: view.tree ?? null,
          drifted: view.drifted === true,
          hasProposal: view.hasProposal === true,
          pending: view.pending ?? 0,
          oldestWait: oldestMs === null ? null : Math.max(0, Math.floor(oldestMs / 86400000)) + ' 天',
          board: view.board && typeof view.board === 'object' ? view.board : null,
          inbox: view.inbox && typeof view.inbox === 'object' ? view.inbox : null,
          cost: view.cost && typeof view.cost === 'object' ? view.cost : null,
          stage: view.stage && typeof view.stage === 'object' ? view.stage : null,
        };
      } catch (err) {
        void err;
        return null;
      }
    }

    // 收件箱写动作（answer / consult / mergeRequests）：同一条 connection.rpc 通道。
    async function callOrgAction(method, payload) {
      try {
        const res = await connectionRef.rpc.call('/agent-org', method, payload);
        if (!res || res.ok !== true) {
          return { ok: false, error: (res && res.error && res.error.message) || '请求失败' };
        }
        const value = res.value || {};
        if (value && value.ok === false) return value;
        return value;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
