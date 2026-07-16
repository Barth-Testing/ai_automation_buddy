const readline = require('readline');
const path = require('path');
const fs = require('fs');

const BrowserController = require('./src/browser');
const Session = require('./src/session');
const Analyzer = require('./src/analyzer');
const Interpreter = require('./src/interpreter');
const Generator = require('./src/generator');
const Runner = require('./src/runner');
const AIClient = require('./src/ai_client');

const SESSIONS_DIR = path.join(__dirname, 'sessions');
const CONFIG = require('./config/buddy.json');

function createInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '',
  });
}

function promptUser(rl, question) {
  return new Promise(resolve => rl.question(question, resolve));
}

async function main() {
  const rl = createInterface();
  const browser = new BrowserController();
  const session = new Session();
  const analyzer = new Analyzer();
  const aiClient = CONFIG.ai && CONFIG.ai.enabled ? new AIClient(CONFIG.ai) : null;
  const interpreter = new Interpreter(aiClient);
  const generator = new Generator();
  const runner = new Runner(browser);

  console.log();
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║     Playwright Buddy — Interactive Test Builder     ║');
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log();

  console.log('Launching browser...');
  await browser.launch();
  const info = await browser.getPageInfo();
  session.updatePageInfo(info.url, info.title);

  console.log('Browser opened' + (CONFIG.headless ? ' (headless)' : ' (visible window)'));
  console.log();

  let running = true;

  while (running) {
    await showStatus(session);
    console.log();
    const input = await promptUser(rl, '  What would you like to do? > ');

    const cmd = input.trim().toLowerCase();
    const handled = await handleCommand(cmd, input, {
      browser, session, analyzer, interpreter, generator, runner, rl,
      onQuit: () => { running = false; },
    });
    if (handled) continue;

    if (session.getStepCount() === 0) {
      console.log('  No browser session active. Start with: open <url>');
      continue;
    }

    await handleAction(input, browser, session, analyzer, interpreter, rl);
  }

  console.log('\nClosing browser...');
  await browser.close();
  rl.close();
  console.log('Goodbye!');
}

async function handleCommand(cmd, rawInput, ctx) {
  if (cmd === 'quit' || cmd === 'exit' || cmd === 'q' || cmd === 'end') {
    ctx.onQuit();
    return true;
  }

  if (cmd === 'help' || cmd === 'h' || cmd === '?') {
    showHelp();
    return true;
  }

  if (cmd === 'run' || cmd === 'play') {
    await handleRun(ctx.browser, ctx.session, ctx.generator, ctx.runner, ctx.rl);
    return true;
  }

  if (cmd === 'show' || cmd === 'test') {
    showGeneratedTest(ctx.session, ctx.generator);
    return true;
  }

  if (cmd.startsWith('save ') || cmd === 'save' || cmd.startsWith('save to ')) {
    if (cmd === 'save to file' || cmd === 'save') {
      const name = await promptUser(ctx.rl, '  Filename (default: test_<timestamp>): ');
      await handleSave(ctx.session, ctx.generator, name);
    } else if (cmd.startsWith('save to ')) {
      const name = cmd.slice(8).trim();
      await handleSave(ctx.session, ctx.generator, name || '');
    } else {
      const name = cmd.slice(5).trim();
      await handleSave(ctx.session, ctx.generator, name || '');
    }
    return true;
  }

  if (cmd === 'export') {
    const name = await promptUser(ctx.rl, '  Export filename: ');
    await handleSave(ctx.session, ctx.generator, name || 'exported_test');
    return true;
  }

  if (cmd === 'undo' || cmd === 'back') {
    const removed = ctx.session.undo();
    if (removed) console.log(`  Removed step ${removed.order}: ${removed.description}`);
    else console.log('  No steps to undo.');
    return true;
  }

  if (cmd === 'reset' || cmd === 'clear' || cmd === 'new') {
    ctx.session.reset();
    const info = await ctx.browser.getPageInfo();
    ctx.session.updatePageInfo(info.url, info.title);
    console.log('  Session reset.');
    return true;
  }

  if (cmd === 'status' || cmd === 's') {
    return true;
  }

  if (cmd === 'elements' || cmd === 'els' || cmd === 'show elements' ||
      cmd === 'webelements' || cmd === 'show all webelements') {
    await showElements(ctx.browser);
    return true;
  }

  if (cmd === 'page' || cmd === 'pageinfo') {
    const info = await ctx.browser.getPageInfo();
    console.log(`  URL:   ${info.url}`);
    console.log(`  Title: ${info.title}`);
    return true;
  }

  if (cmd.startsWith('list') || cmd === 'steps') {
    listSteps(ctx.session);
    return true;
  }

  if (cmd.startsWith('step ')) {
    const num = parseInt(cmd.slice(5));
    showStep(ctx.session, num);
    return true;
  }

  if (cmd === 'screenshot' || cmd === 'ss') {
    try {
      const path = await ctx.browser.page.screenshot({ path: `screenshot_${Date.now()}.png`, fullPage: true });
      console.log(`  Screenshot saved.`);
    } catch (err) {
      console.log(`  Screenshot failed: ${err.message}`);
    }
    return true;
  }

  if (cmd.startsWith('open ') || cmd.startsWith('go to ') || cmd.startsWith('navigate ')) {
    await handleAction(rawInput, ctx.browser, ctx.session, ctx.analyzer, ctx.interpreter, ctx.rl);
    return true;
  }

  return false;
}

function listSteps(session) {
  const steps = session.getAllSteps();
  if (steps.length === 0) {
    console.log('  No steps recorded yet.');
    return;
  }
  console.log(`  Steps (${steps.length} total):`);
  for (const s of steps) {
    console.log(`    ${s.order}. ${s.description}`);
  }
}

function showStep(session, num) {
  const steps = session.getAllSteps();
  if (num < 1 || num > steps.length) {
    console.log(`  No step #${num}. Steps: 1-${steps.length}`);
    return;
  }
  const s = steps[num - 1];
  console.log(`  Step ${s.order}: ${s.description}`);
  console.log(`  Type: ${s.type}`);
  if (s.selector) console.log(`  Selector: ${s.selector}`);
  if (s.value) console.log(`  Value: ${s.value}`);
  if (s.target) console.log(`  Target: ${s.target}`);
  console.log(`  Code:`);
  console.log(`    ${s.code}`);
}

async function showStatus(session) {
  const info = session;
  console.log(`  Current page: ${info.currentTitle || '(no title)'}`);
  console.log(`  URL: ${info.currentUrl}`);
  if (info.getStepCount() > 0) {
    console.log(`  Steps recorded: ${info.getStepCount()}`);
  }
}

function showHelp() {
  console.log();
  console.log('  ── Actions (describe what to do) ──────────────────────');
  console.log('    open <url>          - Navigate to a URL');
  console.log('    click <element>     - Click an element');
  console.log('    type/fill ...       - Fill an input field');
  console.log('    press <key>         - Press a keyboard key');
  console.log('    select ...          - Select a dropdown option');
  console.log('    check/uncheck ...   - Check/uncheck a checkbox');
  console.log('    wait <n>            - Wait n seconds');
  console.log('    verify/assert ...   - Assert something on the page');
  console.log('    scroll ...          - Scroll the page');
  console.log('    screenshot          - Take a screenshot');
  console.log();
  console.log('  ── Session commands ────────────────────────────────────');
  console.log('    run / play          - Execute the current workflow');
  console.log('    show / test         - Show the generated test code');
  console.log('    save                - Save test to a file');
  console.log('    save to <name>      - Save with a specific filename');
  console.log('    export              - Export test to a file');
  console.log('    list / steps        - List all recorded steps');
  console.log('    step <n>            - Show details of step n');
  console.log('    undo / back         - Remove the last step');
  console.log('    reset / new         - Clear all steps');
  console.log();
  console.log('  ── Page commands ───────────────────────────────────────');
  console.log('    elements            - List detected page elements');
  console.log('    show all webelements - List all web elements on page');
  console.log('    pageinfo            - Show current page URL and title');
  console.log('    status              - Show session status');
  console.log();
  console.log('  ── System commands ─────────────────────────────────────');
  console.log('    help                - Show this help');
  console.log('    end / quit          - End session and exit');
  console.log();
}

async function showElements(browser) {
  const elements = await browser.extractElements();
  if (!elements || elements.length === 0) {
    console.log('  No interactive elements detected.');
    return;
  }
  console.log(`  Detected ${elements.length} interactive elements:`);
  const grouped = {};
  for (const el of elements) {
    const cat = el.tag === 'a' ? 'links' :
      el.tag === 'button' || el.type === 'submit' || el.type === 'button' ? 'buttons' :
      el.tag === 'input' && el.type === 'text' ? 'text inputs' :
      el.tag === 'input' && el.type === 'search' ? 'search' :
      el.tag === 'input' && el.type === 'email' ? 'email' :
      el.tag === 'input' ? `inputs (${el.type || 'text'})` :
      el.tag === 'select' ? 'dropdowns' :
      el.tag === 'textarea' ? 'text areas' : el.tag;
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(el);
  }
  for (const [cat, els] of Object.entries(grouped)) {
    console.log(`    ${cat}:`);
    for (const el of els.slice(0, 5)) {
      const label = el.text || el.placeholder || el.ariaLabel || el.name || el.id || '(no label)';
      console.log(`      - ${label.slice(0, 50)} (${el.selector})`);
    }
    if (els.length > 5) console.log(`      ... and ${els.length - 5} more`);
  }
  console.log();
}

async function handleAction(input, browser, session, analyzer, interpreter, rl) {
  const page = browser.page;
  if (!page) {
    console.log('  Browser not available.');
    return;
  }

  let pageInfo = await browser.getPageInfo();
  let elements = null;
  try {
    elements = await analyzer.extractElements(page);
  } catch {}

  interpreter.setPageContext(pageInfo, elements);

  let step = await interpreter.interpret(input, page, elements, pageInfo);
  if (!step) {
    console.log('  Could not understand the action. Try "help" for examples.');
    return;
  }

  let accepted = false;
  let attempts = 0;

  while (!accepted && attempts < 5) {
    attempts++;

    if (attempts > 1) {
      pageInfo = await browser.getPageInfo();
      try { elements = await analyzer.extractElements(page); } catch {}
      interpreter.setPageContext(pageInfo, elements);
      step = await interpreter.interpret(input, page, elements, pageInfo);
      if (!step) {
        console.log('  Could not re-interpret the action.');
        return;
      }
    }

    console.log();
    if (elements && elements.length > 0 && step.element) {
      const el = step.element;
      console.log(`  Matching element: ${el.text || el.placeholder || el.ariaLabel || el.name || el.selector}`);
      console.log(`  Selector: ${el.selector}`);
    }

    console.log(`  Generated code:`);
    console.log(`    ${step.code}`);
    console.log('  Executing...');

    const result = await browser.tryExecute(step);
    const pageInfo = await browser.getPageInfo();

    if (result.success) {
      console.log(`  ✅ Page is now: ${pageInfo.title || pageInfo.url}`);
    } else {
      console.log(`  ⚠️  Execution issue: ${result.error}`);
    }
    console.log();

    const answer = await promptUser(rl, '  Accept this step? (y/n/d) > ');
    const ans = answer.trim().toLowerCase();

    if (ans === 'y' || ans === 'yes') {
      accepted = true;
      session.addStep(step);
      session.setLastAcceptedSnapshot(pageInfo.url, pageInfo.title);
      session.updatePageInfo(pageInfo.url, pageInfo.title);
      console.log(`  ✅ Step ${session.getStepCount()} saved.`);

    } else if (ans === 'd' || ans === 'describe') {
      const feedback = await promptUser(rl, '  Describe what\'s wrong or what you expected: > ');
      await browser.restore(session.getLastAcceptedSnapshot());
      pageInfo = await browser.getPageInfo();
      console.log(`  Restored to: ${pageInfo.title || pageInfo.url}`);
      try {
        elements = await analyzer.extractElements(page);
        interpreter.setPageContext(pageInfo, elements);
        const newStep = await interpreter.reinterpret(input, page, elements, feedback, pageInfo);
        if (newStep) step = newStep;
      } catch {}

    } else {
      await browser.restore(session.getLastAcceptedSnapshot());
      pageInfo = await browser.getPageInfo();
      console.log(`  Restored to: ${pageInfo.title || pageInfo.url}`);
      const feedback = await promptUser(rl, '  What would you like to change? > ');
      try {
        elements = await analyzer.extractElements(page);
        interpreter.setPageContext(pageInfo, elements);
        const newStep = await interpreter.reinterpret(input, page, elements, feedback, pageInfo);
        if (newStep) step = newStep;
      } catch {}
    }
  }

  if (!accepted) {
    console.log('  Step discarded after too many attempts.');
    await browser.restore(session.getLastAcceptedSnapshot());
  }
}

async function handleRun(browser, session, generator, runner, rl) {
  const steps = session.getAllSteps();
  if (steps.length === 0) {
    console.log('  No steps to run. Add some actions first.');
    return;
  }

  console.log(`\n  🎯 Running workflow (${steps.length} steps)...\n`);
  const results = await runner.runAndReport(steps);

  if (results.some(r => !r.success)) {
    const answer = await promptUser(rl, '  Some steps failed. Regenerate from current page state? (y/n) > ');
    if (answer.trim().toLowerCase() === 'y') {
      const info = await browser.getPageInfo();
      session.updatePageInfo(info.url, info.title);
      console.log(`  Updated to current page: ${info.title}`);
    }
  }

  const html = generator.generateHtmlReport(steps, results);
  const reportPath = path.join(SESSIONS_DIR, `report_${Date.now()}.html`);
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  fs.writeFileSync(reportPath, html);
  console.log(`  Report saved: ${reportPath}`);
}

function showGeneratedTest(session, generator) {
  const steps = session.getAllSteps();
  if (steps.length === 0) {
    console.log('  No steps recorded.');
    return;
  }
  const code = generator.generateFullTest(steps, 'my_test');
  console.log();
  console.log('  Generated test:');
  console.log('  ' + '-'.repeat(50));
  console.log(code);
  console.log('  ' + '-'.repeat(50));
}

async function handleSave(session, generator, name) {
  const steps = session.getAllSteps();
  if (steps.length === 0) {
    console.log('  No steps to save.');
    return;
  }
  const filename = name.trim() || `test_${Date.now()}`;
  const filepath = generator.saveTest(steps, SESSIONS_DIR, filename.replace(/\.spec\.js$/i, ''));
  console.log(`  Saved: ${filepath}`);
}

process.on('SIGINT', async () => {
  console.log('\n\nInterrupted. Cleaning up...');
  process.exit(0);
});

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
