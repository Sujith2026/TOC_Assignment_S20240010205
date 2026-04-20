/* ═══════════════════════════════════════════════════════════════════
   CYK & CNF INTERACTIVE PARSER — Full Simulation Engine
   app.js  (v2 — fixed & enhanced)
═══════════════════════════════════════════════════════════════════ */
'use strict';

/* ── Global state ───────────────────────────────────────────────── */
let animPaused = false;
let animDelay  = 700;   // ms between cell steps; slider controls this
let simRunning = false;

/* ══════════════════════════════════════════════════════════════════
   HERO PARTICLES
══════════════════════════════════════════════════════════════════ */
(function spawnParticles() {
  const container = document.getElementById('particles');
  if (!container) return;
  const cols = ['#7c3aed','#2563eb','#06b6d4','#f59e0b','#ec4899','#10b981'];
  for (let i = 0; i < 35; i++) {
    const p   = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 5 + 2;
    p.style.cssText = [
      `width:${size}px`, `height:${size}px`,
      `left:${Math.random()*100}%`,
      `background:${cols[i % cols.length]}`,
      `opacity:.45`,
      `animation-duration:${Math.random()*12+8}s`,
      `animation-delay:${Math.random()*10}s`,
      `filter:blur(${size > 5 ? 1 : 0}px)`
    ].join(';');
    container.appendChild(p);
  }
})();

/* ══════════════════════════════════════════════════════════════════
   SPEED SLIDER  — slider left = slow, slider right = fast
══════════════════════════════════════════════════════════════════ */
{
  const sl = document.getElementById('speed-slider');
  // slider value 100 → slowest (2000 ms), 2000 → fastest (50 ms)
  const toDelay = v => Math.round(2050 - v);
  sl.addEventListener('input', e => {
    animDelay = toDelay(+e.target.value);
    document.getElementById('speed-value').textContent = animDelay;
  });
  animDelay = toDelay(+sl.value);
  document.getElementById('speed-value').textContent = animDelay;
}

/* ══════════════════════════════════════════════════════════════════
   EXAMPLE GRAMMARS
══════════════════════════════════════════════════════════════════ */
const EXAMPLES = {
  baab: {
    grammar: 'S -> AB | BC | a\nA -> BB | CC | a\nB -> CA | SB | b\nC -> AS | CS | b',
    string: 'baab'
  },
  arithmetic: {
    grammar: 'E -> EP | FQ | a | b\nP -> AE\nQ -> BE\nF -> RE\nR -> LE\nL -> (\nA -> +\nB -> *',
    string: 'aab'
  },
  palindrome: {
    grammar: 'S -> AB | BA | AA | BB | a | b\nA -> a\nB -> b',
    string: 'aba'
  }
};

function loadExample(name) {
  const ex = EXAMPLES[name];
  if (!ex) return;
  document.getElementById('grammar-input').value = ex.grammar;
  document.getElementById('string-input').value  = ex.string;
  toast(`Example "${name}" loaded`, 'success');
}

/* ══════════════════════════════════════════════════════════════════
   TOAST
══════════════════════════════════════════════════════════════════ */
function toast(msg, type = 'success') {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

/* ══════════════════════════════════════════════════════════════════
   RESET
══════════════════════════════════════════════════════════════════ */
function resetAll() {
  simRunning = false; animPaused = false;
  setPlaceholder('cnf-content',         '⚗️', 'Run the simulation to see CNF conversion steps');
  setPlaceholder('cyk-table-container', '📊', 'Run the simulation to see the CYK table');
  setPlaceholder('tree-container',      '🌳', 'Parse tree will appear after CYK completes');
  const cf = document.getElementById('cnf-final');
  if (cf) { cf.innerHTML = ''; cf.classList.add('hidden'); }
  document.getElementById('cyk-explanation').textContent = '';
  document.getElementById('verdict-box').classList.add('hidden');
  document.getElementById('cyk-controls').classList.add('hidden');
  document.getElementById('error-box').classList.add('hidden');
  document.getElementById('live-complexity').classList.add('hidden');
  document.getElementById('parse-btn').disabled = false;
  document.getElementById('pause-btn').textContent = '⏸ Pause';
}

function setPlaceholder(id, icon, msg) {
  document.getElementById(id).innerHTML =
    `<div class="placeholder-card"><div class="placeholder-icon">${icon}</div><p>${msg}</p></div>`;
}

/* ══════════════════════════════════════════════════════════════════
   GRAMMAR PARSER
   Returns { start, rules: { NT: [[sym,…],…] } }

   Handles BOTH notation styles:
     Spaced:   S -> A B | B C | a    → [['A','B'],['B','C'],['a']]
     Compact:  S -> AB | BC | a      → [['A','B'],['B','C'],['a']]
   Rule: a token of ALL uppercase ASCII letters is split char-by-char.
   Tokens with digits / subscripts (S₀, T0) are kept whole.
══════════════════════════════════════════════════════════════════ */
function expandToken(tok) {
  // Pure uppercase ASCII → split each letter as its own NT
  if (/^[A-Z]{2,}$/.test(tok)) return tok.split('');
  return [tok];
}

function parseGrammar(raw) {
  const rules = {};
  let start = null;
  for (const line of raw.trim().split('\n').map(s => s.trim()).filter(Boolean)) {
    if (!line.includes('->')) throw new Error(`Missing "->" in: ${line}`);
    const sep = line.indexOf('->');
    const lhs = line.slice(0, sep).trim();
    if (!/^[A-Z][A-Za-z0-9₀-₉_]*$/.test(lhs))
      throw new Error(`LHS "${lhs}" must start with uppercase`);
    if (!start) start = lhs;
    if (!rules[lhs]) rules[lhs] = [];
    const rhs = line.slice(sep + 2);
    for (const alt of rhs.split('|')) {
      // Expand compact tokens: 'AB' → ['A','B'], 'a' → ['a'], 'S₀' → ['S₀']
      const syms = alt.trim().split(/\s+/).filter(Boolean)
                      .flatMap(expandToken);
      if (syms.length) rules[lhs].push(syms);
    }
  }
  if (!start) throw new Error('Empty grammar');
  return { start, rules };
}

/* ══════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════ */
const cloneRules = r => Object.fromEntries(Object.entries(r).map(([k,v]) => [k, v.map(p=>[...p])]));
const isNT = s => /^[A-Z]/.test(s);
const isTerm = s => !isNT(s);
const escHtml = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const sleep = ms => new Promise(res => setTimeout(res, ms));
const prodsEqual = (a, b) => a.length === b.length && a.every((s,i) => s === b[i]);
const hasRule = (prods, p) => prods.some(q => prodsEqual(q, p));

/* ══════════════════════════════════════════════════════════════════
   CNF CONVERSION  — returns { steps[], cnfRules, cnfStart }
══════════════════════════════════════════════════════════════════ */
function convertToCNF(grammar) {
  const steps = [];
  let { start } = grammar;
  let rules = cloneRules(grammar.rules);
  const snap = () => cloneRules(rules);

  /* ── Step 0: Original ─────────────────────────────────────── */
  steps.push({ step:0, title:'Original CFG', desc:'Input grammar before any transformation.', changes:[], rules:snap(), start });

  /* ── Step 1: New start symbol ─────────────────────────────── */
  // Explicitly scan only the RHS of every rule to see if `start` appears.
  // Object.keys = LHS symbols (ignored here). Object.values = RHS productions.
  const rhsHits = [];   // rules where start appears on RHS
  for (const [lhs, prods] of Object.entries(rules)) {
    for (const prod of prods) {
      if (prod.includes(start)) {
        rhsHits.push(`${lhs} → ${prod.join(' ')}`);
      }
    }
  }
  const startOnRHS = rhsHits.length > 0;
  const changes1 = [];
  if (startOnRHS) {
    const s0 = start + '₀';
    rules[s0] = [[start]];
    changes1.push(`+ ${s0} → ${start}  (new start symbol added)`);
    start = s0;
  }
  steps.push({
    step: 1,
    title: 'New Start Symbol (S₀)',
    desc: startOnRHS
      ? `"${grammar.start}" appears on the RHS of ${rhsHits.length} rule(s): [${rhsHits.join(' ; ')}]. ` +
        `A new start ${start} → ${grammar.start} is added so the original start never appears on a RHS in CNF.`
      : `"${grammar.start}" does NOT appear on the RHS of any rule — it only appears as a LHS head. No new start symbol needed.`,
    changes: changes1, rules: snap(), start
  });

  /* ── Step 2: Eliminate ε-productions ─────────────────────── */
  const nullable = new Set();
  let chg = true;
  while (chg) {
    chg = false;
    for (const [nt, prods] of Object.entries(rules)) {
      for (const p of prods) {
        const eps = p.length===1 && p[0]==='ε';
        const allNull = p.length > 0 && p.every(s => nullable.has(s));
        if ((eps || allNull) && !nullable.has(nt)) { nullable.add(nt); chg = true; }
      }
    }
  }
  const changes2 = [];
  if (nullable.size) {
    for (const nt of Object.keys(rules)) {
      const expanded = [];
      for (const prod of rules[nt]) {
        if (prod.length===1 && prod[0]==='ε') { changes2.push(`- ${nt} → ε  removed`); continue; }
        if (!hasRule(expanded, prod)) expanded.push(prod);
        // all non-empty subsets of nullable positions
        const nullPos = prod.reduce((a,s,i) => (nullable.has(s) ? [...a,i] : a), []);
        for (let mask = 1; mask < (1 << nullPos.length); mask++) {
          const np = prod.filter((_,i) => {
            const bit = nullPos.indexOf(i);
            return bit === -1 || !((mask >> bit) & 1);
          });
          if (np.length > 0 && !hasRule(expanded, np)) {
            expanded.push(np);
            changes2.push(`+ ${nt} → ${np.join(' ')}  (nullable expansion)`);
          }
        }
      }
      rules[nt] = expanded;
    }
  }
  steps.push({ step:2, title:'Eliminate ε-Productions', desc: nullable.size
    ? `Nullable: {${[...nullable].join(', ')}}. ε-rules removed; combinations added.`
    : 'No ε-productions found.',
    changes:changes2, rules:snap(), start });

  /* ── Step 3: Eliminate unit productions ──────────────────── */
  const changes3 = [];
  let again = true;
  while (again) {
    again = false;
    outer: for (const nt of Object.keys(rules)) {
      for (let i = 0; i < rules[nt].length; i++) {
        const p = rules[nt][i];
        if (p.length===1 && isNT(p[0]) && p[0] !== nt) {
          const B = p[0];
          changes3.push(`- ${nt} → ${B}  (unit; replacing with rules of ${B})`);
          rules[nt].splice(i, 1);
          for (const bp of (rules[B]||[])) {
            if (!hasRule(rules[nt], bp)) rules[nt].push([...bp]);
          }
          again = true; break outer;
        }
      }
    }
  }
  steps.push({ step:3, title:'Eliminate Unit Productions', desc: changes3.length
    ? 'Unit rules A → B replaced by A → (all productions of B).'
    : 'No unit productions found.',
    changes:changes3, rules:snap(), start });

  /* ── Step 4: Eliminate useless symbols ──────────────────── */
  // Generating
  const gen = new Set();
  again = true;
  while (again) {
    again = false;
    for (const [nt, prods] of Object.entries(rules)) {
      if (!gen.has(nt) && prods.some(p => p.every(s => isTerm(s) || gen.has(s)))) {
        gen.add(nt); again = true;
      }
    }
  }
  // Reachable
  const reach = new Set([start]);
  again = true;
  while (again) {
    again = false;
    for (const nt of [...reach]) {
      for (const p of (rules[nt]||[])) {
        for (const s of p) if (isNT(s) && !reach.has(s)) { reach.add(s); again = true; }
      }
    }
  }
  const useful = new Set([...gen].filter(s => reach.has(s)));
  const changes4 = [];
  for (const nt of [...Object.keys(rules)]) {
    if (!useful.has(nt)) { delete rules[nt]; changes4.push(`- Remove ${nt} (useless)`); continue; }
    const before = rules[nt].length;
    rules[nt] = rules[nt].filter(p => p.every(s => isTerm(s) || useful.has(s)));
    if (rules[nt].length < before) changes4.push(`- Pruned rules in ${nt} referencing useless symbols`);
  }
  steps.push({ step:4, title:'Eliminate Useless Symbols', desc: changes4.length
    ? `Useful: {${[...useful].join(', ')}}. Non-generating / unreachable NTs removed.`
    : 'No useless symbols found.',
    changes:changes4, rules:snap(), start });

  /* ── Step 5: Proper CNF (terminal wrappers + binarise) ───── */
  const termMap   = {};  // terminal → fresh NT
  const changes5  = [];
  let termCtr = 0, binCtr = 0;

  const termFor = t => {
    if (termMap[t]) return termMap[t];
    const nt = `T${termCtr++}`;
    termMap[t] = nt;
    rules[nt]  = [[t]];
    changes5.push(`+ ${nt} → ${t}  (terminal wrapper)`);
    return nt;
  };

  for (const nt of [...Object.keys(rules)]) {
    const newProds = [];
    for (const prod of rules[nt]) {
      // Already A → a  or A → BC
      if (prod.length===1 && isTerm(prod[0])) { newProds.push(prod); continue; }
      if (prod.length===2 && prod.every(isNT))   { newProds.push(prod); continue; }
      // Replace terminals in long rules
      let cur = prod.map(s => isTerm(s) ? termFor(s) : s);
      // Right-binarise
      while (cur.length > 2) {
        const fresh = `V${binCtr++}`;
        const pair  = cur.splice(cur.length-2, 2);
        rules[fresh] = [pair];
        changes5.push(`+ ${fresh} → ${pair.join(' ')}  (binarise)`);
        cur.push(fresh);
      }
      if (!hasRule(newProds, cur)) newProds.push(cur);
    }
    rules[nt] = newProds;
  }
  steps.push({ step:5, title:'Convert to Proper CNF (A→BC | A→a)', desc:
    'Terminal wrappers added for mixed rules. Long rules right-binarised.',
    changes:changes5, rules:snap(), start });

  return { steps, cnfRules: rules, cnfStart: start };
}

/* ══════════════════════════════════════════════════════════════════
   RENDER CNF STEPS
══════════════════════════════════════════════════════════════════ */
function renderCNFSteps(steps) {
  const root = document.getElementById('cnf-content');
  root.innerHTML = '';
  steps.forEach((s, idx) => {
    const card = document.createElement('div');
    card.className = 'cnf-step-card';
    card.style.animationDelay = `${idx * 0.07}s`;
    const ruleCount = Object.values(s.rules).reduce((a,p) => a + p.length, 0);

    const changesHTML = s.changes.length ? `
      <ul class="cnf-change-list">
        ${s.changes.slice(0,10).map(c => `
          <li>
            <span class="change-icon">${c[0]==='+'?'✅':c[0]==='-'?'❌':'🔄'}</span>
            <code style="font-family:var(--font-code);font-size:.82rem;color:var(--text-secondary)">${escHtml(c)}</code>
          </li>`).join('')}
        ${s.changes.length>10 ? `<li style="color:var(--text-muted)">…+${s.changes.length-10} more</li>` : ''}
      </ul>` : `<p style="color:var(--text-muted);font-size:.83rem">No changes in this step.</p>`;

    const rulesHTML = Object.entries(s.rules).slice(0,24).flatMap(([nt,prods]) =>
      prods.map(p => `<div class="rule-chip">
        <span class="rule-lhs">${escHtml(nt)}</span>
        <span class="rule-arrow">→</span>
        <span class="rule-rhs">${p.map(escHtml).join(' ')}</span>
      </div>`)
    ).join('') + (ruleCount>24 ? `<div class="rule-chip" style="color:var(--text-muted)">…+${ruleCount-24} more</div>` : '');

    card.innerHTML = `
      <div class="cnf-step-header">
        <div class="cnf-step-num">${s.step}</div>
        <div class="cnf-step-title">${escHtml(s.title)}</div>
        <div class="cnf-step-badge">${ruleCount} rule${ruleCount!==1?'s':''}</div>
      </div>
      <div class="cnf-step-body">
        <p class="cnf-step-desc">${escHtml(s.desc)}</p>
        ${changesHTML}
        <div class="rules-grid" style="margin-top:1rem">${rulesHTML}</div>
      </div>`;
    root.appendChild(card);
  });
}

/* ══════════════════════════════════════════════════════════════════
   RENDER FINAL CNF GRAMMAR PANEL
   Shows the final CNF grammar clearly before CYK runs
══════════════════════════════════════════════════════════════════ */
function renderCNFFinal(cnfRules, cnfStart) {
  const el = document.getElementById('cnf-final');
  if (!el) return;

  const ruleLines = Object.entries(cnfRules).map(([nt, prods]) => {
    const alts = prods.map(p => p.join(' ')).join(' | ');
    return { nt, alts, isStart: nt === cnfStart };
  });

  const totalRules = Object.values(cnfRules).reduce((a,p) => a + p.length, 0);
  const totalNTs   = Object.keys(cnfRules).length;

  el.innerHTML = `
    <div class="cnf-final-card">
      <div class="cnf-final-header">
        <div class="cnf-final-icon">✅</div>
        <div>
          <div class="cnf-final-title">Final CNF Grammar</div>
          <div class="cnf-final-sub">
            Start symbol: <strong>${escHtml(cnfStart)}</strong> ·
            ${totalNTs} non-terminals · ${totalRules} productions ·
            All rules are <strong>A → BC</strong> or <strong>A → a</strong>
          </div>
        </div>
        <div class="cnf-final-badge">CNF ✓</div>
      </div>
      <div class="cnf-final-body">
        ${ruleLines.map(r => `
          <div class="cnf-final-rule ${r.isStart ? 'start-rule' : ''}">
            <span class="cnf-final-lhs">${escHtml(r.nt)}</span>
            <span class="cnf-final-arrow">→</span>
            <span class="cnf-final-rhs">${escHtml(r.alts)}</span>
            ${r.isStart ? '<span class="cnf-start-tag">START</span>' : ''}
          </div>`).join('')}
      </div>
      <div class="cnf-final-note">
        ⓘ  The CYK table below is computed using this CNF grammar.
        Every cell [i, ℓ] holds the set of non-terminals that can derive
        the substring <code>w[i … i+ℓ−1]</code>.
      </div>
    </div>`;

  el.classList.remove('hidden');
}

/* ══════════════════════════════════════════════════════════════════
   CYK ALGORITHM
   table[i][l] = Set of NTs that derive w[i … i+l-1]  (0-indexed)
══════════════════════════════════════════════════════════════════ */
function runCYK(cnfRules, cnfStart, w) {
  const n = w.length;
  // table[i][l] Set<string>
  const table     = Array.from({length:n}, () => Array.from({length:n+1}, () => new Set()));
  // backtrack[i][l][NT] = {type:'terminal',ch} | {type:'rule',B,C,k}
  const backtrack = Array.from({length:n}, () => Array.from({length:n+1}, () => ({})));
  const steps = [];

  /* base case: length 1 */
  for (let i = 0; i < n; i++) {
    for (const [nt, prods] of Object.entries(cnfRules)) {
      for (const p of prods) {
        if (p.length===1 && p[0]===w[i]) {
          if (!table[i][1].has(nt)) {
            table[i][1].add(nt);
            backtrack[i][1][nt] = { type:'terminal', ch:w[i] };
          }
        }
      }
    }
    steps.push({ i, l:1, kind:'base',
      info:`w[${i+1}]='${w[i]}'`,
      explanation:`Base row: cell[${i+1},1] — scanning character '${escHtml(w[i])}' → {${[...table[i][1]].join(', ')||'∅'}}` });
  }

  /* fill: length 2..n */
  for (let l = 2; l <= n; l++) {
    for (let i = 0; i <= n-l; i++) {
      const splits = [];
      for (let k = 1; k < l; k++) {
        for (const [nt, prods] of Object.entries(cnfRules)) {
          for (const p of prods) {
            if (p.length===2) {
              const [B,C] = p;
              if (table[i][k].has(B) && table[i+k][l-k].has(C)) {
                if (!table[i][l].has(nt)) {
                  table[i][l].add(nt);
                  backtrack[i][l][nt] = { type:'rule', B, C, k };
                }
                splits.push(`${nt}→${B}·${C} @ k=${k}`);
              }
            }
          }
        }
      }
      const found = [...table[i][l]];
      steps.push({ i, l, kind:'fill',
        info:`w[${i+1}..${i+l}]="${w.slice(i,i+l)}"`,
        splits,
        explanation:`Cell[${i+1},${l}] spans "${escHtml(w.slice(i,i+l))}" — ` +
          (found.length ? `found: {${found.join(', ')}} via [${splits.slice(0,3).join(' | ')}${splits.length>3?'…':''}]` : '∅ (no rule applies)') });
    }
  }

  return { table, backtrack, accepts: n>0 && table[0][n].has(cnfStart), n, steps, w };
}

/* ══════════════════════════════════════════════════════════════════
   RENDER CYK TABLE — LIVE ANIMATED FILL
══════════════════════════════════════════════════════════════════ */
async function renderCYKLive({ table, n, steps, w, accepts }, cnfStart) {
  document.getElementById('cyk-controls').classList.remove('hidden');

  /* --- Build DOM structure --------------------------------- */
  const container = document.getElementById('cyk-table-container');
  container.innerHTML = '';

  const outerDiv = document.createElement('div');
  outerDiv.className = 'cyk-table-outer';

  /* Left row-labels (column-reverse, so l=1 at bottom) */
  const labelsDiv = document.createElement('div');
  labelsDiv.className = 'cyk-row-labels';
  for (let l = 1; l <= n; l++) {
    const lbl = document.createElement('div');
    lbl.className  = 'cyk-row-label';
    lbl.innerHTML  = `<span style="color:var(--purple-light);font-weight:700">ℓ=${l}</span>`;
    labelsDiv.appendChild(lbl);
  }
  outerDiv.appendChild(labelsDiv);

  /* Pyramid + string labels */
  const wrapDiv = document.createElement('div');
  wrapDiv.className = 'cyk-table-wrapper';

  const pyramid = document.createElement('div');
  pyramid.className = 'cyk-pyramid';

  /* cellRefs[i][l] → DOM element */
  const cellRefs = Array.from({length:n}, () => []);

  for (let l = 1; l <= n; l++) {
    const row = document.createElement('div');
    row.className = 'cyk-row';
    for (let i = 0; i <= n-l; i++) {
      const cell = document.createElement('div');
      cell.id        = `cell-${i}-${l}`;
      cell.className = 'cyk-cell empty';
      cell.title     = `table[${i+1}][${l}]`;

      /* small index label */
      const idx = document.createElement('span');
      idx.className   = 'cell-idx';
      idx.textContent = `[${i+1},${l}]`;
      cell.appendChild(idx);

      row.appendChild(cell);
      cellRefs[i][l] = cell;
    }
    pyramid.appendChild(row);
  }
  wrapDiv.appendChild(pyramid);

  /* String letters row */
  const strRow = document.createElement('div');
  strRow.className = 'cyk-string-row';
  for (let i = 0; i < n; i++) {
    const sc = document.createElement('div');
    sc.className   = 'cyk-string-cell';
    sc.textContent = w[i];
    strRow.appendChild(sc);
  }
  wrapDiv.appendChild(strRow);

  outerDiv.appendChild(wrapDiv);
  container.appendChild(outerDiv);

  /* --- Animate -------------------------------------------- */
  const expl     = document.getElementById('cyk-explanation');
  const stepInfo = document.getElementById('cyk-step-info');

  for (let si = 0; si < steps.length; si++) {
    while (animPaused) await sleep(80);
    if (!simRunning) return;

    const step = steps[si];
    const cell = cellRefs[step.i]?.[step.l];
    if (!cell) continue;

    cell.classList.replace('empty','filling') || cell.classList.add('filling');
    expl.textContent     = step.explanation;
    stepInfo.textContent = `Step ${si+1} / ${steps.length}  ·  ${step.info}`;

    await sleep(animDelay * 0.55);
    while (animPaused) await sleep(80);
    if (!simRunning) return;

    /* Commit cell content */
    const nts = [...table[step.i][step.l]];
    cell.className = nts.length ? 'cyk-cell filled' : 'cyk-cell empty';

    /* Rebuild interior */
    cell.innerHTML = '';
    const idxSpan = document.createElement('span');
    idxSpan.className   = 'cell-idx';
    idxSpan.textContent = `[${step.i+1},${step.l}]`;
    cell.appendChild(idxSpan);

    if (nts.length) {
      nts.forEach(nt => {
        const tag = document.createElement('span');
        tag.className   = 'nt-tag';
        tag.textContent = nt;
        cell.appendChild(tag);
      });
    } else {
      const em = document.createElement('span');
      em.style.cssText = 'color:var(--text-muted);font-size:.68rem';
      em.textContent   = '∅';
      cell.appendChild(em);
    }

    await sleep(animDelay * 0.45);
  }

  /* Highlight accept cell */
  if (n > 0) {
    const topCell = cellRefs[0]?.[n];
    if (topCell) topCell.classList.toggle('accepted', accepts);
  }

  expl.textContent     = accepts
    ? `✅ Start symbol "${cnfStart}" IS in table[1][${n}] → string ACCEPTED`
    : `❌ Start symbol "${cnfStart}" NOT in table[1][${n}] → string REJECTED`;
  stepInfo.textContent = `Complete — ${steps.length} steps, ${n} symbols`;
}

/* ══════════════════════════════════════════════════════════════════
   VERDICT BOX
══════════════════════════════════════════════════════════════════ */
function showVerdict(accepts, w, cnfStart) {
  const box = document.getElementById('verdict-box');
  box.className = `verdict-box ${accepts?'accepted':'rejected'}`;
  box.classList.remove('hidden');
  box.innerHTML = accepts ? `
    <div class="verdict-icon">✅</div>
    <div class="verdict-title">String ACCEPTED</div>
    <div class="verdict-detail">
      "<code style="font-family:var(--font-code);font-size:1rem;color:#6ee7b7">${escHtml(w)}</code>"
      belongs to the language.<br/>
      <span style="color:var(--text-muted);font-size:.9rem">
        ${escHtml(cnfStart)} found in table[1][${w.length}] of the CYK DP table.
      </span>
    </div>` : `
    <div class="verdict-icon">❌</div>
    <div class="verdict-title">String REJECTED</div>
    <div class="verdict-detail">
      "<code style="font-family:var(--font-code);font-size:1rem;color:#fca5a5">${escHtml(w)}</code>"
      does NOT belong to the language.<br/>
      <span style="color:var(--text-muted);font-size:.9rem">
        ${escHtml(cnfStart)} not found in table[1][${w.length}].
      </span>
    </div>`;
  box.scrollIntoView({ behavior:'smooth', block:'nearest' });
}

/* ══════════════════════════════════════════════════════════════════
   PARSE TREE — RECONSTRUCT & RENDER SVG
══════════════════════════════════════════════════════════════════ */
function buildTree(backtrack, nt, i, l) {
  const node = { nt, i, l, children:[] };
  const entry = backtrack[i]?.[l]?.[nt];
  if (!entry) return node;
  if (entry.type === 'terminal') {
    node.children = [{ nt:`'${entry.ch}'`, i, l, leaf:true, children:[] }];
  } else {
    const { B, C, k } = entry;
    node.children = [ buildTree(backtrack, B, i, k), buildTree(backtrack, C, i+k, l-k) ];
  }
  return node;
}

function renderTree(root) {
  const container = document.getElementById('tree-container');

  const R = 22, DX = 70, DY = 85;

  /* Compute sub-tree widths */
  function measure(node) {
    if (!node.children.length) { node.w = DX; return; }
    node.children.forEach(measure);
    node.w = node.children.reduce((s,c) => s + c.w, 0);
  }

  /* Assign x,y */
  function place(node, x, depth) {
    node.cy = depth * DY + R + 30;
    if (!node.children.length) {
      node.cx = x + DX/2;
    } else {
      let cx = x;
      node.children.forEach(c => { place(c, cx, depth+1); cx += c.w; });
      node.cx = (node.children[0].cx + node.children[node.children.length-1].cx) / 2;
    }
  }

  measure(root);
  place(root, 0, 0);

  /* Collect all nodes */
  const allNodes = [];
  (function collect(n){ allNodes.push(n); n.children.forEach(collect); })(root);

  const svgW = Math.max(500, Math.max(...allNodes.map(n=>n.cx)) + DX/2 + 20);
  const svgH = Math.max(200, Math.max(...allNodes.map(n=>n.cy)) + DY);

  /* Build SVG strings */
  let edgesHTML = '', nodesHTML = '';

  allNodes.forEach((n, ni) => {
    n.children.forEach(c => {
      edgesHTML += `<path class="tree-edge" d="M ${n.cx} ${n.cy+R} C ${n.cx} ${(n.cy+c.cy)/2+10}, ${c.cx} ${(n.cy+c.cy)/2-10}, ${c.cx} ${c.cy-R}"/>`;
    });
    const isRoot = n === root;
    const cls = isRoot ? 'start' : n.leaf ? 'leaf' : 'internal';
    const delay = (n.cy / DY * 0.06).toFixed(2);
    nodesHTML += `
      <g class="tree-node ${cls}" style="animation:cell-pop .45s ease both;animation-delay:${delay}s">
        <circle cx="${n.cx}" cy="${n.cy}" r="${R}"/>
        <text x="${n.cx}" y="${n.cy}">${escHtml(n.nt)}</text>
      </g>`;
  });

  container.innerHTML = `
    <div class="tree-svg-wrap">
      <svg class="parse-tree" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">
        <defs>
          <filter id="glow">
            <feGaussianBlur stdDeviation="2" result="coloredBlur"/>
            <feMerge><feMergeNode in="coloredBlur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        <g>${edgesHTML}</g>
        <g>${nodesHTML}</g>
      </svg>
    </div>`;
}

/* ══════════════════════════════════════════════════════════════════
   LIVE COMPLEXITY PANEL
══════════════════════════════════════════════════════════════════ */
function showLiveComplexity(n, cnfRules) {
  const G = Object.values(cnfRules).reduce((a,p) => a+p.length, 0);
  const V = Object.keys(cnfRules).length;
  const box = document.getElementById('live-complexity');
  box.classList.remove('hidden');
  document.getElementById('lc-values').innerHTML = [
    ['n  (input length)',       n,              ''],
    ['|G| (rules in CNF)',      G,              ''],
    ['|V| (non-terminals)',     V,              ''],
    ['CYK time  ≈ n³·|G|',    (n**3*G).toLocaleString(), ' ops'],
    ['CYK space ≈ n²·|V|',    (n**2*V).toLocaleString(), ' cells'],
  ].map(([label, val, unit]) =>
    `<div class="lc-row"><span>${label}</span><span class="lc-val">${val}${unit}</span></div>`
  ).join('');
}

/* ══════════════════════════════════════════════════════════════════
   PAUSE / RESUME
══════════════════════════════════════════════════════════════════ */
function togglePause() {
  animPaused = !animPaused;
  document.getElementById('pause-btn').textContent = animPaused ? '▶ Resume' : '⏸ Pause';
}

/* ══════════════════════════════════════════════════════════════════
   ▶ MAIN — startParsing()
══════════════════════════════════════════════════════════════════ */
async function startParsing() {
  if (simRunning) return;

  const grammarRaw = document.getElementById('grammar-input').value;
  const w          = document.getElementById('string-input').value.trim();
  const errBox     = document.getElementById('error-box');
  errBox.classList.add('hidden');

  if (!grammarRaw.trim()) return showErr('Please enter a grammar.');
  if (!w)                  return showErr('Please enter a string to parse.');

  let grammar;
  try { grammar = parseGrammar(grammarRaw); }
  catch(e) { return showErr(`Grammar parse error: ${e.message}`); }

  /* kick off */
  simRunning = true; animPaused = false;
  document.getElementById('parse-btn').disabled = true;
  document.getElementById('verdict-box').classList.add('hidden');
  document.getElementById('cyk-controls').classList.add('hidden');
  document.getElementById('cyk-explanation').textContent = '';
  document.getElementById('live-complexity').classList.add('hidden');

  /* ── 1. CNF ────────────────────────────────────────────────── */
  setPlaceholder('cnf-content', '<div class="spinner"></div>', 'Converting to Chomsky Normal Form…');
  await sleep(350);

  let cnfResult;
  try { cnfResult = convertToCNF(grammar); }
  catch(e) { showErr(`CNF error: ${e.message}`); stop(); return; }

  const { steps, cnfRules, cnfStart } = cnfResult;
  renderCNFSteps(steps);
  renderCNFFinal(cnfRules, cnfStart);
  document.getElementById('cnf-section').scrollIntoView({ behavior:'smooth' });
  await sleep(800);

  /* ── 2. CYK run ────────────────────────────────────────────── */
  setPlaceholder('cyk-table-container', '<div class="spinner"></div>', 'Running CYK algorithm…');
  await sleep(350);

  let cyk;
  try { cyk = runCYK(cnfRules, cnfStart, w); }
  catch(e) { showErr(`CYK error: ${e.message}`); stop(); return; }

  showLiveComplexity(w.length, cnfRules);
  document.getElementById('cyk-section').scrollIntoView({ behavior:'smooth' });
  await sleep(350);

  /* ── 3. Animated table ─────────────────────────────────────── */
  await renderCYKLive(cyk, cnfStart);
  if (!simRunning) return;

  await sleep(500);
  showVerdict(cyk.accepts, w, cnfStart);
  await sleep(700);

  /* ── 4. Parse tree ─────────────────────────────────────────── */
  if (cyk.accepts && w.length > 0) {
    const tree = buildTree(cyk.backtrack, cnfStart, 0, w.length);
    renderTree(tree);
  } else {
    setPlaceholder('tree-container', '🌿',
      cyk.accepts ? 'Tree not available (empty string)' : 'String rejected — no parse tree');
  }
  document.getElementById('tree-section').scrollIntoView({ behavior:'smooth' });

  stop();
  toast(cyk.accepts ? '✅ String accepted by the grammar!' : '❌ String not in language', cyk.accepts ? 'success' : 'error');
}

function showErr(msg) {
  const box = document.getElementById('error-box');
  box.textContent = `⚠ ${msg}`;
  box.classList.remove('hidden');
}
function stop() {
  simRunning = false;
  document.getElementById('parse-btn').disabled = false;
}
