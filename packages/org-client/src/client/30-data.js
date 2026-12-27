    // 检测当前会话是否为 org 项目（workspace 下有 org/layout.yml）。
    async function isOrgProject(remote, sessionId, signal) {
      try {
        const listing = await remote.workspaceFiles.list(sessionId, 'org', signal);
        if (!listing.ok || !listing.value) return false;
        return listing.value.entries.some((e) => e.type === 'file' && e.name === 'layout.yml');
      } catch (err) {
        void err;
        return false;
      }
    }

    // 展平编队树 → 节点列表（含 sessionId）。
    function flattenTree(node, out = []) {
      if (!node) return out;
      out.push(node);
      for (const c of node.children || []) flattenTree(c, out);
      return out;
    }

    // 读 org-core 写的状态条快照 org/.status.json（只含文件派生状态；活体 running 走 useSessionStatus）。
    async function readStatusbar(remote, sessionId, signal) {
      const project = await isOrgProject(remote, sessionId, signal);
      if (!project) return { project: false };
      let snap;
      try {
        const read = await remote.workspaceFiles.read(sessionId, 'org/.status.json', {}, signal);
        if (!read.ok || !read.value) return { project: true, ready: false };
        snap = JSON.parse(read.value.text);
      } catch (err) {
        void err;
        return { project: true, ready: false };
      }
      const oldestMs = typeof snap.oldestWaitMs === 'number' ? snap.oldestWaitMs : null;
      return {
        project: true,
        ready: true,
        silenced: snap.silenced === true,
        tree: snap.tree ?? null,
        drifted: snap.drifted === true,
        hasProposal: snap.hasProposal === true,
        pending: snap.pending ?? 0,
        oldestWait: oldestMs === null ? null : Math.max(0, Math.floor(oldestMs / 86400000)) + ' 天',
        board: snap.board && typeof snap.board === 'object' ? snap.board : null,
      };
    }
