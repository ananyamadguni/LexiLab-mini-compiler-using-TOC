const SAMPLES = {
  passFail: `int age = 20;
int marks = 85;

if (marks > 40) {
    print("PASS");
} else {
    print("FAIL");
}`,
  nestedLoops: `int i = 0;
int total = 0;
while (i < 3) {
    int j = 0;
    while (j < 2) {
        total = total + i * 10 + j;
        j = j + 1;
    }
    i = i + 1;
}
print(total);`,
  functions: `func addBonus(int score, int bonus) {
    int result = score + bonus;
    return result;
}

int finalMarks = addBonus(80, 15);
if (finalMarks >= 90) {
    print("EXCELLENT");
}`,
  lexBug: `int age = 20;
int marks@score = 85;
print(age);`,
  synBug: `int age = 20;
int marks = 85

if (marks > 40) {
    print("PASS");
}`
};

const KEYWORDS = new Set(["int", "float", "string", "if", "else", "while", "func", "return", "print"]);

const CHALLENGES = [
  {
    code: `int marks = 85;\nif (marks > 40) {\n    print("PASS")\n}`,
    options: [
      "Lexical Error: 'marks' is not a valid identifier",
      "Syntax Error: Missing semicolon ';' after print(\"PASS\") on line 3",
      "Syntax Error: 'if' requires an 'else' block",
      "Valid Program: No errors exist"
    ],
    answer: 1,
    explanation: "Line 3 ends with print(\"PASS\") without a terminating ';' delimiter required by the CFG PrintStmt rule."
  },
  {
    code: `int 1stRank = 100;\nprint(1stRank);`,
    options: [
      "Lexical Error: Identifier '1stRank' starts with a digit (DFA trapped in q_err)",
      "Syntax Error: Missing parentheses in print",
      "Syntax Error: 'int' cannot store 100",
      "Valid Program: Identifiers can start with numbers"
    ],
    answer: 0,
    explanation: "Identifiers follow [a-zA-Z_][a-zA-Z0-9_]*. Starting with '1' transitions the DFA from q_num into trap state q_err."
  },
  {
    code: `int i = 0;\nwhile (i < 5) {\n    i = i + 1;\n`,
    options: [
      "Lexical Error: '<' is an unknown operator",
      "Syntax Error: Unclosed '{' block — PDA stack still has '{' at EOF",
      "Syntax Error: Variable 'i' cannot be reassigned",
      "Valid Program: Closing braces are optional"
    ],
    answer: 1,
    explanation: "The Pushdown Automaton (PDA) pushed '{' onto the stack at line 2, but reached EOF without popping a matching '}'."
  }
];

let dfaSteps = [];
let dfaIdx = 0;
let dfaTimer = null;

let pdaSnapshots = [];
let pdaSimIdx = 0;
let pdaTimer = null;

let stageDescriptions = [
  "Raw source characters waiting in editor buffer.",
  "Run Analyze Code to execute DFA lexical scanning.",
  "Run Analyze Code to validate CFG rules & PDA stack.",
  "Run Analyze Code to generate the hierarchical parse tree."
];
let treeZoom = 1;
let lastReport = "";
let liveDebounce = null;

// ==========================================
// 1. LIVE SYNTAX HIGHLIGHTING & LINE NUMBERS
// ==========================================
function syncEditor() {
  const editor = document.getElementById("codeEditor");
  const code = editor.value;
  const lines = code.split("\n");
  document.getElementById("lineNumbers").innerHTML = lines.map((_, i) => i + 1).join("<br>");

  const escaped = code
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const highlighted = escaped.replace(
    /("[^"]*")|\b(int|float|string|if|else|while|func|return|print)\b|\b(\d+(?:\.\d+)?)\b|([+\-*/=<>!]+)/g,
    (match, str, kw, num, op) => {
      if (str) return `<span class="hl-str">${str}</span>`;
      if (kw) return `<span class="hl-kw">${kw}</span>`;
      if (num) return `<span class="hl-num">${num}</span>`;
      if (op) return `<span class="hl-op">${op}</span>`;
      return match;
    }
  );

  document.getElementById("highlightLayer").innerHTML = highlighted + "\n";

  const branches = (code.match(/\b(if|while|func)\b/g) || []).length;
  document.getElementById("complexityBadge").textContent =
    `Complexity: ${branches + 1} • ${lines.length} Lines`;
}

// ==========================================
// 2. DFA LEXICAL ANALYZER WITH EDGE TRACKING
// ==========================================
function tokenize(source) {
  const tokens = [];
  const steps = [{ ch: "START", from: "q0", state: "q0", edge: null, buf: "", tokIdx: -1 }];
  let i = 0, line = 1, col = 1;

  const isAlpha = (c) => /[a-zA-Z_]/.test(c);
  const isDigit = (c) => /[0-9]/.test(c);

  while (i < source.length) {
    const ch = source[i];

    if (/\s/.test(ch)) {
      if (ch === "\n") { line++; col = 1; } else { col++; }
      i++;
      continue;
    }

    if (ch === '"') {
      const startCol = col;
      const tIdx = tokens.length;
      let str = '"';
      steps.push({ ch: '"', from: "q0", state: "q_id", edge: "e_id", buf: str, tokIdx: tIdx });
      i++; col++;
      while (i < source.length && source[i] !== '"' && source[i] !== "\n") {
        str += source[i];
        steps.push({ ch: source[i], from: "q_id", state: "q_id", edge: "e_id_loop", buf: str, tokIdx: tIdx });
        i++; col++;
      }
      if (source[i] !== '"') {
        steps.push({ ch: "EOF", from: "q_id", state: "q_err", edge: "e_err", buf: str, tokIdx: -1 });
        return {
          tokens,
          steps,
          error: {
            phase: "Lexical Error",
            line,
            reason: `Unterminated string literal starting at line ${line}, col ${startCol}.`,
            fix: `Add a closing double quote " at the end of ${str}`
          }
        };
      }
      str += '"';
      steps.push({ ch: '"', from: "q_id", state: "q_id", edge: "e_id_loop", buf: str, tokIdx: tIdx });
      i++; col++;
      tokens.push({ value: str, type: "String", line, col: startCol });
      continue;
    }

    if (isAlpha(ch)) {
      const startCol = col;
      const tIdx = tokens.length;
      let word = "";
      let first = true;
      while (i < source.length && (isAlpha(source[i]) || isDigit(source[i]))) {
        word += source[i];
        steps.push({
          ch: source[i],
          from: first ? "q0" : "q_id",
          state: "q_id",
          edge: first ? "e_id" : "e_id_loop",
          buf: word,
          tokIdx: tIdx
        });
        first = false;
        i++; col++;
      }
      const type = KEYWORDS.has(word) ? "Keyword" : "Identifier";
      tokens.push({ value: word, type, line, col: startCol });
      continue;
    }

    if (isDigit(ch)) {
      const startCol = col;
      const tIdx = tokens.length;
      let num = "";
      let first = true;
      while (i < source.length && (isDigit(source[i]) || source[i] === ".")) {
        num += source[i];
        steps.push({
          ch: source[i],
          from: first ? "q0" : "q_num",
          state: "q_num",
          edge: first ? "e_num" : "e_num_loop",
          buf: num,
          tokIdx: tIdx
        });
        first = false;
        i++; col++;
      }
      if (i < source.length && isAlpha(source[i])) {
        while (i < source.length && /[a-zA-Z0-9_]/.test(source[i])) {
          num += source[i++];
          col++;
        }
        steps.push({ ch: num, from: "q_num", state: "q_err", edge: "e_err", buf: num, tokIdx: -1 });
        return {
          tokens,
          steps,
          error: {
            phase: "Lexical Error",
            line,
            reason: `Invalid token '${num}' at line ${line}: identifiers cannot start with a digit.`,
            fix: `Rename '${num}' so it starts with a letter (e.g., var_${num}).`
          }
        };
      }
      tokens.push({ value: num, type: "Number", line, col: startCol });
      continue;
    }

    const two = source.slice(i, i + 2);
    if (["==", "!=", "<=", ">="].includes(two)) {
      const tIdx = tokens.length;
      steps.push({ ch: two, from: "q0", state: "q_op", edge: "e_op", buf: two, tokIdx: tIdx });
      tokens.push({ value: two, type: "Relational", line, col });
      i += 2; col += 2;
      continue;
    }

    if ("<>".includes(ch)) {
      const tIdx = tokens.length;
      steps.push({ ch, from: "q0", state: "q_op", edge: "e_op", buf: ch, tokIdx: tIdx });
      tokens.push({ value: ch, type: "Relational", line, col });
      i++; col++;
      continue;
    }

    if ("+-*/=".includes(ch)) {
      const tIdx = tokens.length;
      steps.push({ ch, from: "q0", state: "q_op", edge: "e_op", buf: ch, tokIdx: tIdx });
      tokens.push({ value: ch, type: "Operator", line, col });
      i++; col++;
      continue;
    }

    if ("(){};,".includes(ch)) {
      const tIdx = tokens.length;
      steps.push({ ch, from: "q0", state: "q_op", edge: "e_op", buf: ch, tokIdx: tIdx });
      tokens.push({ value: ch, type: "Separator", line, col });
      i++; col++;
      continue;
    }

    steps.push({ ch, from: "q0", state: "q_err", edge: "e_err", buf: ch, tokIdx: -1 });
    return {
      tokens,
      steps,
      error: {
        phase: "Lexical Error",
        line,
        reason: `Unrecognized character '${ch}' at line ${line}, col ${col} is not in language alphabet Σ.`,
        fix: `Remove '${ch}' or replace it with a valid letter, digit, or operator.`
      }
    };
  }

  return { tokens, steps, error: null };
}

function drawDfa(active = "q0", activeEdge = null, isAnimating = false) {
  const svg = document.getElementById("dfaSvg");
  const states = [
    { id: "q0", x: 65, y: 102, label: "q0", sub: "Start", acc: false },
    { id: "q_id", x: 235, y: 45, label: "q_id", sub: "ID/KW/STR", acc: true },
    { id: "q_num", x: 430, y: 45, label: "q_num", sub: "NUM", acc: true },
    { id: "q_op", x: 235, y: 158, label: "q_op", sub: "OP/SEP", acc: true },
    { id: "q_err", x: 430, y: 158, label: "q_err", sub: "TRAP", acc: false, err: true }
  ];

  const edgePaths = {
    e_id: "M 85 89 L 213 50",
    e_id_loop: "M 223 25 C 215 -4, 255 -4, 247 25",
    e_num: "M 88 97 L 406 47",
    e_num_loop: "M 418 25 C 410 -4, 450 -4, 442 25",
    e_op: "M 85 115 L 213 153",
    e_err: "M 88 107 L 406 153"
  };

  let out = `
    <defs>
      <marker id="arw" viewBox="0 0 10 10" refX="22" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#8b7ca1" />
      </marker>
      <marker id="arwPink" viewBox="0 0 10 10" refX="22" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#f48fb1" />
      </marker>
    </defs>

    <line x1="15" y1="102" x2="42" y2="102" stroke="#f48fb1" stroke-width="2" />

    <path id="p_e_id" d="${edgePaths.e_id}" fill="none" stroke="#4e4166" stroke-width="1.6"
          class="${activeEdge === "e_id" ? "edge-active" : ""}"
          marker-end="url(#${activeEdge === "e_id" ? "arwPink" : "arw"})" />
    <text x="125" y="57" fill="#56d4c8" font-size="10" font-family="monospace">[a-zA-Z_"]</text>

    <path id="p_e_id_loop" d="${edgePaths.e_id_loop}" fill="none" stroke="#4e4166" stroke-width="1.5"
          class="${activeEdge === "e_id_loop" ? "edge-active" : ""}" />
    <text x="235" y="11" fill="#a395b5" font-size="9.5" text-anchor="middle">[a-z0-9_]</text>

    <path id="p_e_num" d="${edgePaths.e_num}" fill="none" stroke="#4e4166" stroke-width="1.4" stroke-dasharray="4,3"
          class="${activeEdge === "e_num" ? "edge-active" : ""}"
          marker-end="url(#${activeEdge === "e_num" ? "arwPink" : "arw"})" />
    <text x="290" y="83" fill="#56d4c8" font-size="10" font-family="monospace">[0-9]</text>

    <path id="p_e_num_loop" d="${edgePaths.e_num_loop}" fill="none" stroke="#4e4166" stroke-width="1.5"
          class="${activeEdge === "e_num_loop" ? "edge-active" : ""}" />
    <text x="430" y="11" fill="#a395b5" font-size="9.5" text-anchor="middle">[0-9.]</text>

    <path id="p_e_op" d="${edgePaths.e_op}" fill="none" stroke="#4e4166" stroke-width="1.6"
          class="${activeEdge === "e_op" ? "edge-active" : ""}"
          marker-end="url(#${activeEdge === "e_op" ? "arwPink" : "arw"})" />
    <text x="120" y="150" fill="#56d4c8" font-size="10" font-family="monospace">op / ; ( )</text>

    <path id="p_e_err" d="${edgePaths.e_err}" fill="none" stroke="#ef5350" stroke-width="1.3" stroke-dasharray="3,3"
          class="${activeEdge === "e_err" ? "edge-active" : ""}"
          marker-end="url(#${activeEdge === "e_err" ? "arwPink" : "arw"})" />
    <text x="285" y="122" fill="#ef5350" font-size="10" font-family="monospace">invalid ∉ Σ</text>
  `;

  if (isAnimating && activeEdge && edgePaths[activeEdge]) {
    out += `
      <circle r="5.5" fill="#ffd166" stroke="#120d14" stroke-width="1.5">
        <animateMotion dur="0.32s" repeatCount="1" fill="freeze" path="${edgePaths[activeEdge]}" />
      </circle>
    `;
  }

  for (const s of states) {
    const isAct = s.id === active;
    const fill = isAct ? (s.err ? "#ef5350" : "#f48fb1") : "#191524";
    const stroke = s.err ? "#ef5350" : s.acc ? "#56d4c8" : "#f48fb1";
    const txt = isAct ? "#120d14" : "#f4effa";

    out += `
      ${isAct && isAnimating ? `<circle cx="${s.x}" cy="${s.y}" r="20" class="state-ripple" />` : ""}
      <circle cx="${s.x}" cy="${s.y}" r="19.5" fill="${fill}" stroke="${stroke}" stroke-width="2" />
      ${s.acc ? `<circle cx="${s.x}" cy="${s.y}" r="15" fill="none" stroke="${isAct ? "#120d14" : "#56d4c8"}" stroke-width="1.4" />` : ""}
      <text x="${s.x}" y="${s.y + 4}" fill="${txt}" font-size="10.5" font-weight="bold" font-family="monospace" text-anchor="middle">${s.label}</text>
      <text x="${s.x}" y="${s.y + 31}" fill="#a395b5" font-size="9.5" text-anchor="middle">${s.sub}</text>
    `;
  }
  svg.innerHTML = out;
}

function updateDfaReadout(isAnimating = false) {
  const s = dfaSteps[dfaIdx] || { ch: "-", state: "q0", edge: null, buf: "", tokIdx: -1 };
  drawDfa(s.state, s.edge, isAnimating);
  document.getElementById("dfaChar").textContent = s.ch;
  document.getElementById("dfaState").textContent = s.state;
  document.getElementById("dfaBuf").textContent = `"${s.buf}"`;

  const tape = document.getElementById("dfaTape");
  const visibleSteps = dfaSteps.slice(1, 50);
  tape.innerHTML = visibleSteps.map((step, i) => {
    const realIdx = i + 1;
    const cls = realIdx === dfaIdx ? "tape-cell now" : realIdx < dfaIdx ? "tape-cell past" : "tape-cell";
    return `<div class="${cls}">${escapeHtml(step.ch)}</div>`;
  }).join("");

  // Scroll ONLY inside the tape container (prevents page shaking/glitching)
  const activeCell = tape.querySelector(".now");
  if (activeCell) {
    tape.scrollLeft = activeCell.offsetLeft - tape.offsetLeft - tape.clientWidth / 2 + activeCell.clientWidth / 2;
  }

  // Scroll ONLY inside the token table container
  const tableWrap = document.querySelector(".token-table-wrap");
  const rows = document.querySelectorAll("#tokenTableBody tr");
  rows.forEach((tr, idx) => {
    const isMatch = idx === s.tokIdx;
    tr.classList.toggle("active-tok-row", isMatch);
    if (isMatch && tableWrap) {
      tableWrap.scrollTop = tr.offsetTop - tableWrap.clientHeight / 2;
    }
  });
}

function startDfaAnimation() {
  stopDfaAnimation();
  if (dfaSteps.length <= 1) return;
  if (dfaIdx >= dfaSteps.length - 1) dfaIdx = 0;
  updateDfaReadout(true);

  dfaTimer = setInterval(() => {
    if (dfaIdx < dfaSteps.length - 1) {
      dfaIdx++;
      updateDfaReadout(true);
    } else {
      stopDfaAnimation();
    }
  }, 360);
}

function stopDfaAnimation() {
  if (dfaTimer !== null) {
    clearInterval(dfaTimer);
    dfaTimer = null;
  }
  updateDfaReadout(false);
}

function resetDfaAnimation() {
  stopDfaAnimation();
  dfaIdx = 0;
  updateDfaReadout(false);
}

// ==========================================
// 3. CFG PARSER + PDA STACK + LEFTMOST DERIVATION
// ==========================================
function parseTokens(tokens) {
  let pos = 0;
  let totalChecks = 0;

  const stack = [{ sym: "Z0", ctx: "Bottom" }];
  const snapshots = [
    {
      stack: [{ sym: "Z0", ctx: "Bottom" }],
      rule: "INIT: δ(q0, ε, Z0) → (q_parse, Z0)",
      desc: "Initialize PDA stack with bottom marker Z0"
    }
  ];

  const derivations = ["PROGRAM"];
  let currentForm = ["PROGRAM"];

  const peek = () => tokens[pos] || null;
  const prevLine = () => (pos > 0 ? tokens[pos - 1].line : 1);

  function recordDerivation(nonTerminal, rhsList) {
    const idx = currentForm.indexOf(nonTerminal);
    if (idx !== -1) {
      currentForm.splice(idx, 1, ...rhsList);
      derivations.push(currentForm.join(" "));
    }
  }

  function pushPDA(sym, context) {
    stack.push({ sym, ctx: context });
    snapshots.push({
      stack: stack.map((item) => ({ ...item })),
      rule: `PUSH '${sym}': δ(q, '${sym}', top) → (q, ${sym}·top)`,
      desc: `Push '${sym}' (${context})`
    });
  }

  function popPDA(expected, context, line) {
    const top = stack[stack.length - 1];
    if (top.sym !== expected) {
      throw syntaxError(
        line,
        expected,
        `PDA Stack Mismatch (${context}): Expected '${expected}' on stack top, found '${top.sym}'.`,
        `Ensure every opening '${expected}' is properly closed before this point.`
      );
    }
    stack.pop();
    snapshots.push({
      stack: stack.map((item) => ({ ...item })),
      rule: `POP '${expected}': δ(q, close, '${expected}') → (q, ε)`,
      desc: `Pop '${expected}' (${context})`
    });
  }

  function syntaxError(line, badCode, reason, fix) {
    const err = new Error(reason);
    err.doctor = { phase: "Syntax Error", line, badCode, reason, fix };
    return err;
  }

  function expect(type, val = null, customFix = null) {
    totalChecks++;
    const tok = peek();
    if (!tok) {
      const ln = prevLine();
      throw syntaxError(
        ln,
        "EOF",
        `Missing '${val || type}' at end of line ${ln}.`,
        customFix || `Add '${val || type}' at the end of line ${ln}.`
      );
    }
    if (tok.type !== type || (val !== null && tok.value !== val)) {
      const ln = val === ";" ? prevLine() : tok.line;
      throw syntaxError(
        ln,
        tok.value,
        val === ";"
          ? `Missing semicolon ';' at line ${ln} (found '${tok.value}' on line ${tok.line}).`
          : `Expected '${val || type}' at line ${tok.line}, but found '${tok.value}'.`,
        customFix || (val === ";" ? `Insert ';' at the end of line ${ln}.` : `Replace '${tok.value}' with '${val || type}'.`)
      );
    }
    pos++;
    return { name: tok.value, role: `${tok.type} (Line ${tok.line})`, children: [] };
  }

  function parseProgram() {
    const root = { name: "PROGRAM", role: "Start Symbol (S)", children: [] };
    while (peek()) {
      recordDerivation("PROGRAM", ["Statement", "PROGRAM"]);
      root.children.push(parseStatement());
    }
    recordDerivation("PROGRAM", ["ε"]);

    if (stack.length !== 1 || stack[0].sym !== "Z0") {
      throw syntaxError(
        prevLine(),
        "EOF",
        `PDA Stack Unclosed: Reached end of file with [${stack.map(s => s.sym).join(", ")}] still on stack.`,
        `Add missing closing '}' or ')' before the end of your program.`
      );
    }

    snapshots.push({
      stack: [{ sym: "Z0", ctx: "Accept" }],
      rule: "ACCEPT: δ(q_parse, ε, Z0) → (q_accept, Z0)",
      desc: "Input consumed & stack reduced to Z0 — Accepted!"
    });

    return { tree: root, checks: Math.max(1, totalChecks), snapshots, derivations };
  }

  function parseStatement() {
    const tok = peek();
    if (tok.type === "Keyword" && ["int", "float", "string"].includes(tok.value)) {
      recordDerivation("Statement", ["Declaration"]);
      return parseDeclaration();
    }
    if (tok.type === "Keyword" && tok.value === "if") {
      recordDerivation("Statement", ["Conditional"]);
      return parseConditional();
    }
    if (tok.type === "Keyword" && tok.value === "while") {
      recordDerivation("Statement", ["WhileLoop"]);
      return parseLoop();
    }
    if (tok.type === "Keyword" && tok.value === "func") {
      recordDerivation("Statement", ["FunctionDecl"]);
      return parseFunction();
    }
    if (tok.type === "Keyword" && tok.value === "print") {
      recordDerivation("Statement", ["PrintStmt"]);
      return parsePrint();
    }
    if (tok.type === "Keyword" && tok.value === "return") {
      recordDerivation("Statement", ["ReturnStmt"]);
      return parseReturn();
    }
    if (tok.type === "Identifier") {
      recordDerivation("Statement", ["Assignment"]);
      return parseAssignment();
    }
    throw syntaxError(
      tok.line,
      tok.value,
      `Unexpected token '${tok.value}' at start of statement on line ${tok.line}.`,
      `Start statements with a type (int/float/string), identifier, if, while, func, or print.`
    );
  }

  function parseDeclaration() {
    const typeNode = expect("Keyword");
    const idNode = expect("Identifier");
    const eqNode = expect("Operator", "=");
    recordDerivation("Declaration", [typeNode.name, idNode.name, "=", "Expr", ";"]);
    const exprNode = parseExpr();
    const semiNode = expect("Separator", ";");
    return {
      name: "Declaration",
      role: `Declaration → ${typeNode.name} ${idNode.name} = ...;`,
      children: [typeNode, idNode, eqNode, exprNode, semiNode]
    };
  }

  function parseAssignment() {
    const idNode = expect("Identifier");
    const eqNode = expect("Operator", "=");
    recordDerivation("Assignment", [idNode.name, "=", "Expr", ";"]);
    const exprNode = parseExpr();
    const semiNode = expect("Separator", ";");
    return {
      name: "Assignment",
      role: `Assignment → ${idNode.name} = ...;`,
      children: [idNode, eqNode, exprNode, semiNode]
    };
  }

  function parsePrint() {
    const kw = expect("Keyword", "print");
    pushPDA("(", "print()");
    const lp = expect("Separator", "(");
    recordDerivation("PrintStmt", ["print", "(", "Expr", ")", ";"]);
    const expr = parseExpr();
    popPDA("(", "print()", prevLine());
    const rp = expect("Separator", ")");
    const semi = expect("Separator", ";");
    return { name: "PrintStmt", role: "Print Statement", children: [kw, lp, expr, rp, semi] };
  }

  function parseReturn() {
    const kw = expect("Keyword", "return");
    recordDerivation("ReturnStmt", ["return", "Expr", ";"]);
    const expr = parseExpr();
    const semi = expect("Separator", ";");
    return { name: "ReturnStmt", role: "Return Statement", children: [kw, expr, semi] };
  }

  function parseConditional() {
    const kw = expect("Keyword", "if");
    pushPDA("(", "if-cond");
    const lp = expect("Separator", "(");
    recordDerivation("Conditional", ["if", "(", "Expr", ")", "Block"]);
    const cond = parseExpr();
    popPDA("(", "if-cond", prevLine());
    const rp = expect("Separator", ")");
    const thenBlk = parseBlock("if-body");
    const children = [kw, lp, cond, rp, thenBlk];

    if (peek() && peek().type === "Keyword" && peek().value === "else") {
      children.push(expect("Keyword", "else"));
      children.push(parseBlock("else-body"));
    }
    return { name: "Conditional", role: "Conditional → if (...) { ... }", children };
  }

  function parseLoop() {
    const kw = expect("Keyword", "while");
    pushPDA("(", "while-cond");
    const lp = expect("Separator", "(");
    recordDerivation("WhileLoop", ["while", "(", "Expr", ")", "Block"]);
    const cond = parseExpr();
    popPDA("(", "while-cond", prevLine());
    const rp = expect("Separator", ")");
    const body = parseBlock("while-loop");
    return { name: "WhileLoop", role: "Loop → while (...) { ... }", children: [kw, lp, cond, rp, body] };
  }

  function parseFunction() {
    const kw = expect("Keyword", "func");
    const name = expect("Identifier");
    pushPDA("(", `${name.name}()`);
    const lp = expect("Separator", "(");
    recordDerivation("FunctionDecl", ["func", name.name, "(", "Params", ")", "Block"]);
    const params = { name: "Params", role: "Parameter List", children: [] };

    if (peek() && peek().value !== ")") {
      params.children.push(expect("Keyword"));
      params.children.push(expect("Identifier"));
      while (peek() && peek().value === ",") {
        params.children.push(expect("Separator", ","));
        params.children.push(expect("Keyword"));
        params.children.push(expect("Identifier"));
      }
    }
    popPDA("(", `${name.name}()`, prevLine());
    const rp = expect("Separator", ")");
    const body = parseBlock(`func:${name.name}`);
    return { name: "FunctionDecl", role: `Function → func ${name.name}(...)`, children: [kw, name, lp, params, rp, body] };
  }

  function parseBlock(ctx) {
    pushPDA("{", ctx);
    const lb = expect("Separator", "{", "Open blocks with '{'.");
    const stmts = [];
    while (peek() && peek().value !== "}") {
      stmts.push(parseStatement());
    }
    const rb = expect("Separator", "}", "Add a closing '}' to match the opening '{'.");
    popPDA("{", ctx, prevLine());
    return { name: "Block", role: `Scoped Block (${ctx})`, children: [lb, ...stmts, rb] };
  }

  function parseExpr() {
    recordDerivation("Expr", ["Term"]);
    let left = parseTerm();
    while (peek() && (peek().type === "Relational" || ["+", "-"].includes(peek().value))) {
      const op = expect(peek().type);
      const right = parseTerm();
      left = { name: "Expression", role: `Binary Expression (${op.name})`, children: [left, op, right] };
    }
    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    while (peek() && ["*", "/"].includes(peek().value)) {
      const op = expect("Operator");
      const right = parseFactor();
      left = { name: "Term", role: `Arithmetic Term (${op.name})`, children: [left, op, right] };
    }
    return left;
  }

  function parseFactor() {
    const tok = peek();
    if (!tok) {
      throw syntaxError(prevLine(), "EOF", "Unexpected end of expression.", "Complete the expression with a number or identifier.");
    }
    if (tok.type === "Number" || tok.type === "String") {
      return expect(tok.type);
    }
    if (tok.type === "Identifier") {
      const id = expect("Identifier");
      if (peek() && peek().value === "(") {
        pushPDA("(", `call:${id.name}`);
        const lp = expect("Separator", "(");
        const args = [];
        if (peek() && peek().value !== ")") {
          args.push(parseExpr());
          while (peek() && peek().value === ",") {
            args.push(expect("Separator", ","));
            args.push(parseExpr());
          }
        }
        popPDA("(", `call:${id.name}`, prevLine());
        const rp = expect("Separator", ")");
        return { name: "FuncCall", role: `Call → ${id.name}(...)`, children: [id, lp, ...args, rp] };
      }
      return id;
    }
    if (tok.value === "(") {
      pushPDA("(", "group-expr");
      const lp = expect("Separator", "(");
      const inner = parseExpr();
      popPDA("(", "group-expr", prevLine());
      const rp = expect("Separator", ")");
      return { name: "Group", role: "Parenthesized Expression", children: [lp, inner, rp] };
    }
    throw syntaxError(tok.line, tok.value, `Unexpected '${tok.value}' in expression on line ${tok.line}.`, "Expected a number, string, or variable.");
  }

  return parseProgram();
}

function updatePdaStepUI() {
  const tower = document.getElementById("pdaStackVisual");
  const ruleBox = document.getElementById("pdaActiveRule");
  const counter = document.getElementById("pdaStepCounter");
  const logContainer = document.getElementById("pdaLog");
  const logItems = document.querySelectorAll("#pdaLog li");

  if (pdaSnapshots.length === 0) {
    tower.innerHTML = `
      <div class="stack-frame frame-z0 is-top">
        <span class="idx">[0]</span>
        <span class="sym">Z0</span>
        <span class="tag">TOP</span>
      </div>`;
    counter.textContent = "0 / 0";
    return;
  }

  const snap = pdaSnapshots[pdaSimIdx];
  counter.textContent = `${pdaSimIdx + 1} / ${pdaSnapshots.length}`;
  ruleBox.textContent = snap.rule;

  tower.innerHTML = snap.stack.map((item, idx) => {
    const isTop = idx === snap.stack.length - 1;
    const theme = item.sym === "Z0" ? "frame-z0" : item.sym === "{" ? "frame-brace" : "frame-paren";
    return `
      <div class="stack-frame ${theme} ${isTop ? "is-top" : ""}">
        <span class="idx">[${idx}]</span>
        <span class="sym">${item.sym}</span>
        <span class="tag">${isTop ? "TOP" : item.ctx}</span>
      </div>`;
  }).join("");

  logItems.forEach((li, idx) => {
    const isMatch = idx === pdaSimIdx;
    li.classList.toggle("active-step", isMatch);
    if (isMatch && logContainer) {
      logContainer.scrollTop = li.offsetTop - logContainer.offsetTop - logContainer.clientHeight / 2;
    }
  });
}

// ==========================================
// 4. SVG PARSE TREE RENDERER
// ==========================================
function renderParseTree(root) {
  const svg = document.getElementById("parseTreeSvg");
  let leafX = 48;
  const levelH = 66;
  let maxDepth = 0;

  function layout(node, depth = 0) {
    node.depth = depth;
    maxDepth = Math.max(maxDepth, depth);
    node.y = 36 + depth * levelH;
    if (!node.children || node.children.length === 0) {
      node.x = leafX;
      leafX += 74;
    } else {
      node.children.forEach((c) => layout(c, depth + 1));
      node.x = (node.children[0].x + node.children[node.children.length - 1].x) / 2;
    }
  }

  layout(root);
  svg.setAttribute("width", Math.max(1150, leafX + 50));
  svg.setAttribute("height", Math.max(330, (maxDepth + 1) * levelH + 50));

  let edges = "";
  let nodes = "";

  function draw(node) {
    const isTerminal = !node.children || node.children.length === 0;
    for (const c of node.children || []) {
      const midY = (node.y + c.y) / 2;
      edges += `<path d="M ${node.x} ${node.y} C ${node.x} ${midY}, ${c.x} ${midY}, ${c.x} ${c.y}"
                      fill="none" stroke="#4c3f66" stroke-width="1.7" />`;
      draw(c);
    }

    const w = Math.max(46, node.name.length * 8.4 + 18);
    const fill = isTerminal ? "#1d1829" : "#f48fb1";
    const stroke = isTerminal ? "#56d4c8" : "#f8bbd0";
    const textFill = isTerminal ? "#56d4c8" : "#120d14";
    const delay = (node.depth * 0.08).toFixed(2);

    nodes += `
      <g class="tree-node" style="animation-delay:${delay}s"
         onclick="showNodeInfo('${node.name.replace(/'/g, "\\'")}', '${node.role.replace(/'/g, "\\'")}')">
        <rect x="${node.x - w / 2}" y="${node.y - 13}" width="${w}" height="26" rx="7"
              fill="${fill}" stroke="${stroke}" stroke-width="1.6" />
        <text x="${node.x}" y="${node.y + 4}" fill="${textFill}" font-size="11.5" font-weight="bold"
              font-family="monospace" text-anchor="middle">${escapeHtml(node.name)}</text>
      </g>
    `;
  }

  draw(root);
  svg.innerHTML = edges + nodes;
}

window.showNodeInfo = function (name, role) {
  document.getElementById("treeBreadcrumb").innerHTML =
    `Selected Node: <strong style="color:#f48fb1">${escapeHtml(name)}</strong> &rarr; ${escapeHtml(role)}`;
};

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ==========================================
// 5. MAIN ANALYZE CONTROLLER (NO AUTO-PLAY DFA)
// ==========================================
function analyzeCode() {
  stopDfaAnimation();
  clearInterval(pdaTimer);

  const src = document.getElementById("codeEditor").value;
  const tbody = document.getElementById("tokenTableBody");
  const doctor = document.getElementById("errorDoctor");
  const syntaxBadge = document.getElementById("syntaxBadge");
  const pipelineStatus = document.getElementById("pipelineStatus");
  const pdaLog = document.getElementById("pdaLog");
  const derivList = document.getElementById("derivationList");
  const svg = document.getElementById("parseTreeSvg");

  tbody.innerHTML = "";
  pdaLog.innerHTML = "";
  derivList.innerHTML = "";
  svg.innerHTML = "";

  const lex = tokenize(src);
  dfaSteps = lex.steps;
  dfaIdx = 0;

  document.getElementById("kpiTokens").textContent = lex.tokens.length;

  lex.tokens.forEach((t, idx) => {
    tbody.innerHTML += `
      <tr>
        <td>${idx + 1}</td>
        <td><code>${escapeHtml(t.value)}</code></td>
        <td><span class="tok-tag t-${t.type}">${t.type}</span></td>
        <td>${t.line}</td>
      </tr>`;
  });

  updateDfaReadout(false);

  if (lex.error) {
    document.getElementById("kpiErrors").textContent = "1";
    document.getElementById("kpiScore").textContent = "0%";
    syntaxBadge.className = "status-pill invalid";
    syntaxBadge.textContent = "Lexical Error";
    pipelineStatus.className = "status-pill invalid";
    pipelineStatus.textContent = "Halted at Lexical";

    pdaSnapshots = [];
    updatePdaStepUI();
    document.getElementById("pdaActiveRule").textContent = "Blocked: Fix lexical error first.";

    doctor.className = "doctor-card err";
    doctor.innerHTML = `
      <div class="doc-title">&#9888; Error Doctor: ${lex.error.phase} (Line ${lex.error.line})</div>
      <p class="doc-desc">${escapeHtml(lex.error.reason)}</p>
      <div class="doc-fix">Suggested Fix: ${escapeHtml(lex.error.fix)}</div>
    `;

    stageDescriptions = [
      `Stage 1 (Source Code): Loaded ${src.split("\n").length} lines.`,
      `FAILED in DFA Lexical Analysis at line ${lex.error.line}: ${lex.error.reason}`,
      "Skipped: Syntax & PDA analysis require a valid token stream.",
      "Skipped: No parse tree generated due to lexical error."
    ];
    selectStage(1);
    lastReport = `LexiLab Report — FAILED (Lexical Error on Line ${lex.error.line}): ${lex.error.reason}`;
    return;
  }

  try {
    const { tree, checks, snapshots, derivations } = parseTokens(lex.tokens);
    pdaSnapshots = snapshots;
    pdaSimIdx = snapshots.length - 1;

    snapshots.forEach((s) => {
      pdaLog.innerHTML += `<li>${escapeHtml(s.desc)} &rarr; [${s.stack.map(x => x.sym).join(", ")}]</li>`;
    });
    updatePdaStepUI();

    derivations.slice(0, 70).forEach((step) => {
      derivList.innerHTML += `<li>&rArr; ${escapeHtml(step)}</li>`;
    });

    renderParseTree(tree);

    document.getElementById("kpiErrors").textContent = "0";
    document.getElementById("kpiScore").textContent = "100%";
    syntaxBadge.className = "status-pill valid";
    syntaxBadge.textContent = "Syntax Accepted";
    pipelineStatus.className = "status-pill valid";
    pipelineStatus.textContent = "Valid Program";

    doctor.className = "doctor-card ok";
    doctor.innerHTML = `
      <div class="doc-title">&#10003; Error Doctor: Valid Program (0 Errors)</div>
      <p class="doc-desc">All ${lex.tokens.length} tokens matched the CFG across ${checks} syntax checks with balanced PDA stack.</p>
    `;

    stageDescriptions = [
      `Stage 1 (Source Code): Read ${src.length} characters across ${src.split("\n").length} lines.`,
      `Stage 2 (Lexical Analysis): DFA classified ${lex.tokens.length} valid tokens with 0 illegal characters.`,
      `Stage 3 (Syntax & PDA): Verified ${checks} CFG productions and reduced PDA stack cleanly to Z0.`,
      `Stage 4 (Parse Tree): Generated interactive derivation tree rooted at PROGRAM.`
    ];
    selectStage(3);

    lastReport = [
      "=== LexiLab Compiler Analysis Report ===",
      "Status: Valid Program (Syntax Accepted)",
      `Tokens: ${lex.tokens.length} | Errors: 0 | Syntax Checks: 100%`,
      "\n--- TOKENS ---",
      ...lex.tokens.map((t, i) => `${i + 1}. ${t.value} -> ${t.type} (Line ${t.line})`),
      "\n--- PDA STACK TRACE ---",
      ...snapshots.map((s, i) => `${i + 1}. ${s.rule} | Stack: [${s.stack.map(x => x.sym).join(", ")}]`)
    ].join("\n");
  } catch (err) {
    const doc = err.doctor || { phase: "Syntax Error", line: 1, reason: err.message, fix: "Check grammar syntax." };
    document.getElementById("kpiErrors").textContent = "1";
    document.getElementById("kpiScore").textContent = "50%";
    syntaxBadge.className = "status-pill invalid";
    syntaxBadge.textContent = "Syntax Error";
    pipelineStatus.className = "status-pill invalid";
    pipelineStatus.textContent = "Halted at Syntax";

    pdaSnapshots = [];
    updatePdaStepUI();
    document.getElementById("pdaActiveRule").textContent = `Rejected: ${doc.reason}`;

    doctor.className = "doctor-card err";
    doctor.innerHTML = `
      <div class="doc-title">&#9888; Error Doctor: ${doc.phase} (Line ${doc.line})</div>
      <p class="doc-desc">${escapeHtml(doc.reason)}</p>
      <div class="doc-fix">Suggested Fix: ${escapeHtml(doc.fix)}</div>
    `;

    stageDescriptions = [
      `Stage 1 (Source Code): Loaded ${src.split("\n").length} lines.`,
      `Stage 2 (Lexical Analysis): Passed — ${lex.tokens.length} tokens recognized.`,
      `Stage 3 (Syntax Analysis): FAILED at line ${doc.line} — ${doc.reason}`,
      "Stage 4 (Parse Tree): Blocked until syntax error is resolved."
    ];
    selectStage(2);
    lastReport = `LexiLab Report — FAILED (Syntax Error on Line ${doc.line}): ${doc.reason}`;
  }
}

function selectStage(idx) {
  document.querySelectorAll(".stage-step").forEach((btn, i) => btn.classList.toggle("active", i === idx));
  document.getElementById("stageExplain").textContent = stageDescriptions[idx];
}

// ==========================================
// 6. CHALLENGE MODE & UI EVENTS
// ==========================================
function loadChallenge(index) {
  const ch = CHALLENGES[index];
  document.getElementById("challengeCode").textContent = ch.code;
  const fb = document.getElementById("challengeFeedback");
  fb.classList.add("hidden");

  const opts = document.getElementById("challengeOptions");
  opts.innerHTML = ch.options.map((text, i) =>
    `<button class="opt-btn" onclick="checkChallenge(${index}, ${i})">${escapeHtml(text)}</button>`
  ).join("");
}

window.checkChallenge = function (cIdx, chosen) {
  const ch = CHALLENGES[cIdx];
  const fb = document.getElementById("challengeFeedback");
  const isRight = chosen === ch.answer;
  fb.className = `doctor-card ${isRight ? "ok" : "err"}`;
  fb.innerHTML = `
    <div class="doc-title">${isRight ? "&#10003; Correct Diagnosis!" : "&#10007; Not Quite — Try Again"}</div>
    <p class="doc-desc">${escapeHtml(ch.explanation)}</p>
  `;
};

const editorEl = document.getElementById("codeEditor");
editorEl.addEventListener("input", () => {
  syncEditor();
  if (document.getElementById("liveCompileChk").checked) {
    clearTimeout(liveDebounce);
    liveDebounce = setTimeout(analyzeCode, 180);
  }
});

editorEl.addEventListener("scroll", () => {
  document.getElementById("highlightLayer").scrollTop = editorEl.scrollTop;
  document.getElementById("highlightLayer").scrollLeft = editorEl.scrollLeft;
});

editorEl.addEventListener("keyup", updateCursor);
editorEl.addEventListener("click", updateCursor);
function updateCursor() {
  const before = editorEl.value.slice(0, editorEl.selectionStart).split("\n");
  document.getElementById("cursorPos").textContent = `Ln ${before.length}, Col ${before[before.length - 1].length + 1}`;
}

document.getElementById("sampleSelect").addEventListener("change", (e) => {
  editorEl.value = SAMPLES[e.target.value];
  syncEditor();
  analyzeCode();
});

document.getElementById("analyzeBtn").addEventListener("click", analyzeCode);

document.querySelectorAll(".stage-step").forEach((btn) => {
  btn.addEventListener("click", () => selectStage(Number(btn.dataset.stage)));
});

// Explicit Start / Stop / Step / Reset DFA Controls
document.getElementById("dfaStepBtn").addEventListener("click", () => {
  stopDfaAnimation();
  dfaIdx = dfaIdx < dfaSteps.length - 1 ? dfaIdx + 1 : 0;
  updateDfaReadout(true);
});
document.getElementById("dfaPlayBtn").addEventListener("click", startDfaAnimation);
document.getElementById("dfaStopBtn").addEventListener("click", stopDfaAnimation);
document.getElementById("dfaResetBtn").addEventListener("click", resetDfaAnimation);

// PDA Controls
document.getElementById("pdaPrevBtn").addEventListener("click", () => {
  clearInterval(pdaTimer);
  if (pdaSimIdx > 0) { pdaSimIdx--; updatePdaStepUI(); }
});
document.getElementById("pdaNextBtn").addEventListener("click", () => {
  clearInterval(pdaTimer);
  if (pdaSimIdx < pdaSnapshots.length - 1) { pdaSimIdx++; updatePdaStepUI(); }
});
document.getElementById("pdaAutoBtn").addEventListener("click", () => {
  clearInterval(pdaTimer);
  if (pdaSnapshots.length === 0) return;
  pdaSimIdx = 0;
  updatePdaStepUI();
  pdaTimer = setInterval(() => {
    if (pdaSimIdx < pdaSnapshots.length - 1) { pdaSimIdx++; updatePdaStepUI(); }
    else clearInterval(pdaTimer);
  }, 420);
});

// Parse Tree Zoom
document.getElementById("zoomInBtn").addEventListener("click", () => {
  treeZoom = Math.min(1.7, treeZoom + 0.15);
  document.getElementById("parseTreeSvg").style.transform = `scale(${treeZoom})`;
});
document.getElementById("zoomOutBtn").addEventListener("click", () => {
  treeZoom = Math.max(0.5, treeZoom - 0.15);
  document.getElementById("parseTreeSvg").style.transform = `scale(${treeZoom})`;
});
document.getElementById("zoomResetBtn").addEventListener("click", () => {
  treeZoom = 1;
  document.getElementById("parseTreeSvg").style.transform = "scale(1)";
});

// Tabs
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn, .tab-content").forEach((el) => el.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

// Navbar Views & Modals
document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn[data-view]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("ideView").classList.toggle("hidden", btn.dataset.view !== "ideView");
    document.getElementById("challengeView").classList.toggle("hidden", btn.dataset.view !== "challengeView");
  });
});

document.getElementById("challengeSelect").addEventListener("change", (e) => loadChallenge(Number(e.target.value)));

document.getElementById("openDocsBtn").addEventListener("click", () => {
  document.getElementById("modalTitle").textContent = "LexiLab Language Grammar & Automata Spec";
  document.getElementById("modalBody").innerHTML = `
    <p><strong>1. Lexical DFA (Type-3 Regular):</strong> Recognizes keywords, identifiers <code>[a-zA-Z_][a-zA-Z0-9_]*</code>, numbers <code>[0-9]+</code>, strings <code>"..."</code>, and operators.</p>
    <p><strong>2. Context-Free Grammar &amp; PDA (Type-2):</strong></p>
    <pre>PROGRAM     → Statement*
Statement   → Declaration | Assignment | Conditional | WhileLoop | FunctionDecl | PrintStmt | ReturnStmt
Declaration → ('int' | 'float' | 'string') ID '=' Expr ';'
Conditional → 'if' '(' Expr ')' Block ('else' Block)?
WhileLoop   → 'while' '(' Expr ')' Block
FunctionDecl→ 'func' ID '(' Params? ')' Block
Expr        → Term (('+' | '-' | '>' | '<' | '==' | '!=') Term)*</pre>
  `;
  document.getElementById("infoModal").classList.remove("hidden");
});

document.getElementById("openAboutBtn").addEventListener("click", () => {
  document.getElementById("modalTitle").textContent = "About LexiLab — PS02 Mini Compiler";
  document.getElementById("modalBody").innerHTML = `
    <p><strong>LexiLab</strong> is an interactive Theory of Computation compiler studio demonstrating Deterministic Finite Automata (DFA), Regular Expressions, Context-Free Grammars (CFG), Pushdown Automata (PDA), and Recursive-Descent Parse Trees.</p>
  `;
  document.getElementById("infoModal").classList.remove("hidden");
});

document.getElementById("closeModalBtn").addEventListener("click", () => {
  document.getElementById("infoModal").classList.add("hidden");
});

document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([lastReport], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "LexiLab_Compiler_Report.txt";
  a.click();
});

// Boot with Sample 1 (DFA stays idle at q0 until Play DFA is clicked)
editorEl.value = SAMPLES.passFail;
syncEditor();
analyzeCode();
loadChallenge(0);