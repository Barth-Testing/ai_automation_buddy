const Generator = require('./generator');

class Runner {
  constructor(browserController) {
    this.browser = browserController;
    this.generator = new Generator();
  }

  async runSteps(steps) {
    const results = [];
    for (let i = 0; i < steps.length; i++) {
      const result = await this.runSingleStep(steps[i], i, steps.length);
      results.push(result);
    }
    return results;
  }

  async runSingleStep(step, index, total) {
    const page = this.browser.page;
    if (!page) return { success: false, error: 'No page available' };

    process.stdout.write(`  Step ${index + 1}/${total}: ${step.description} ... `);

    try {
      switch (step.type) {
        case 'navigate':
          await page.goto(step.target, { waitUntil: 'domcontentloaded' });
          break;
        case 'click':
          await page.locator(step.selector).click();
          break;
        case 'fill':
          await page.locator(step.selector).fill(step.value);
          break;
        case 'press_key':
          await page.keyboard.press(step.key);
          break;
        case 'select':
          await page.locator(step.selector).selectOption(step.option);
          break;
        case 'check':
          await page.locator(step.selector).check();
          break;
        case 'uncheck':
          await page.locator(step.selector).uncheck();
          break;
        case 'wait':
          await page.waitForTimeout(step.ms);
          break;
        case 'wait_for_text':
          await page.locator(`text=${step.text}`).waitFor();
          break;
        case 'assert_visible':
          const { expect } = require('@playwright/test');
          // note: expect from @playwright/test needs test context
          // fallback to manual check
          await page.locator(step.selector).waitFor({ state: 'visible' });
          break;
        case 'assert_title':
          const title = await page.title();
          if (!title.includes(step.text)) {
            throw new Error(`Expected title "${step.text}", got "${title}"`);
          }
          break;
        case 'assert_title_contains':
          const title2 = await page.title();
          if (!title2.includes(step.text)) {
            throw new Error(`Expected title to contain "${step.text}", got "${title2}"`);
          }
          break;
        case 'screenshot':
          await page.screenshot({ path: `screenshot_${Date.now()}.png` });
          break;
        case 'scroll':
          await page.evaluate(() => window.scrollBy(0, window.innerHeight));
          break;
        case 'scroll_to':
          await page.locator(step.selector).scrollIntoViewIfNeeded();
          break;
        case 'raw':
          await page.evaluate(step.code);
          break;
        default:
          throw new Error(`Unknown step type: ${step.type}`);
      }
      console.log('✅');
      return { success: true, step: index + 1 };
    } catch (err) {
      console.log('❌');
      return { success: false, step: index + 1, error: err.message || String(err) };
    }
  }

  async runAndReport(steps) {
    const results = await this.runSteps(steps);
    const passed = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;

    console.log(`\n  Results: ${passed} passed, ${failed} failed out of ${steps.length} steps`);

    if (failed > 0) {
      console.log('\n  Failed steps:');
      results.filter(r => !r.success).forEach(r => {
        console.log(`    Step ${r.step}: ${r.error}`);
      });
    }

    return results;
  }
}

module.exports = Runner;
