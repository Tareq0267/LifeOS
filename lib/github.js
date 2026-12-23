'use strict';
/* GitHub PRs, review requests and Actions runs.
   Works unauthenticated (public data, 60 req/h); a github_token in config adds
   private repos + review requests and raises the limit. */

let memo = { at: 0, key: '', val: null, inflight: null };

async function gh(pathname, token) {
  const r = await fetch('https://api.github.com' + pathname, {
    headers: {
      'User-Agent': 'life-dashboard', Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(10000),
  });
  if (r.status === 403 || r.status === 429) {
    const reset = r.headers.get('x-ratelimit-reset');
    throw new Error(`rate limited${reset ? ' until ' + new Date(reset * 1000).toLocaleTimeString() : ''}${token ? '' : ' — add a github_token'}`);
  }
  if (r.status === 401) throw new Error('github_token rejected (401)');
  if (!r.ok) throw new Error(`github ${r.status} on ${pathname.split('?')[0]}`);
  return r.json();
}

const pr = (i) => ({
  title: i.title, number: i.number, url: i.html_url, draft: !!i.draft,
  repo: (i.repository_url || '').split('/').slice(-2).join('/'),
  updated: Date.parse(i.updated_at), comments: i.comments || 0, author: i.user && i.user.login,
});

async function load(user, token) {
  const q = (s) => `/search/issues?q=${encodeURIComponent(s)}&sort=updated&per_page=10`;
  const [repos, mine, reviews, assigned] = await Promise.all([
    token ? gh('/user/repos?sort=pushed&per_page=8&affiliation=owner,collaborator', token) : gh(`/users/${encodeURIComponent(user)}/repos?sort=pushed&per_page=8`),
    gh(q(`is:pr is:open author:${user}`), token),
    token ? gh(q(`is:pr is:open review-requested:${user}`), token) : Promise.resolve(null),
    token ? gh(q(`is:issue is:open assignee:${user}`), token) : Promise.resolve(null),
  ]);

  const recent = repos.filter((r) => !r.archived).slice(0, 5);
  const runs = await Promise.all(recent.map(async (r) => {
    try {
      const j = await gh(`/repos/${r.full_name}/actions/runs?per_page=1`, token);
      const w = j.workflow_runs && j.workflow_runs[0];
      return {
        repo: r.name, full: r.full_name, url: w ? w.html_url : r.html_url, pushed: Date.parse(r.pushed_at),
        run: w ? { name: w.name, status: w.status, conclusion: w.conclusion, branch: w.head_branch, at: Date.parse(w.updated_at), event: w.event } : null,
      };
    } catch { return { repo: r.name, full: r.full_name, url: r.html_url, pushed: Date.parse(r.pushed_at), run: null }; }
  }));

  return {
    user, authed: !!token,
    mine: (mine.items || []).map(pr),
    reviews: reviews ? (reviews.items || []).map(pr) : null,
    assigned: assigned ? (assigned.items || []).map(pr) : null,
    ci: runs,
    at: Date.now(),
  };
}

async function status(cfg, force) {
  const token = cfg.github_token || '';
  const key = cfg.github_user + ':' + (token ? 't' : '');
  const ttl = token ? 3 * 60000 : 10 * 60000;
  if (!force && memo.val && memo.key === key && Date.now() - memo.at < ttl) return memo.val;
  if (memo.inflight) return memo.inflight;
  memo.inflight = load(cfg.github_user, token)
    .then((v) => { memo = { at: Date.now(), key, val: v, inflight: null }; return v; })
    .catch((e) => { memo.inflight = null; if (memo.val && memo.key === key) return { ...memo.val, stale: e.message }; return { error: e.message, authed: !!token }; });
  return memo.inflight;
}

module.exports = { status };
