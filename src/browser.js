const { chromium } = require('playwright');
const path = require('path');
const config = require('../config/buddy.json');

class BrowserController {
  constructor() {
    this.browser = null;
    this.page = null;
    this.config = config;
  }

  async launch() {
    this.browser = await chromium.launch({
      headless: this.config.headless,
      slowMo: this.config.slowMo || 0,
    });
    const context = await this.browser.newContext({
      viewport: this.config.viewport,
    });
    this.page = await context.newPage();
    this.page.setDefaultTimeout(this.config.timeout);
    return this.page;
  }

  async getPageInfo() {
    if (!this.page) return { url: 'about:blank', title: '' };
    try {
      const url = this.page.url();
      const title = await this.page.title();
      return { url, title };
    } catch {
      return { url: 'about:blank', title: '' };
    }
  }

  async navigate(url) {
    const fullUrl = url.startsWith('http://') || url.startsWith('https://')
      ? url : `https://${url}`;
    await this.page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
    return this.getPageInfo();
  }

  async extractElements() {
    return this.page.evaluate(() => {
      const results = [];
      const seen = new Set();

      const interactiveTags = new Set(['a', 'button', 'input', 'select', 'textarea', 'label']);

      function getSelector(el) {
        if (el.id) return `#${CSS.escape(el.id)}`;
        if (el.getAttribute('data-testid')) return `[data-testid="${el.getAttribute('data-testid')}"]`;
        if (el.name) {
          const tag = el.tagName.toLowerCase();
          return `${tag}[name="${CSS.escape(el.name)}"]`;
        }
        if (el.getAttribute('aria-label')) return `[aria-label="${CSS.escape(el.getAttribute('aria-label'))}"]`;
        if (el.getAttribute('placeholder')) return `[placeholder="${CSS.escape(el.getAttribute('placeholder'))}"]`;
        if (el.tagName === 'A' && el.getAttribute('href')) {
          const href = el.getAttribute('href');
          const text = (el.textContent || '').trim().slice(0, 30);
          if (text) return `a:has-text("${CSS.escape(text)}")`;
          return `a[href="${CSS.escape(href)}"]`;
        }
        if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') {
          const text = (el.textContent || '').trim().slice(0, 30);
          if (text) return `button:has-text("${CSS.escape(text)}")`;
        }
        if (el.className && typeof el.className === 'string') {
          return `${el.tagName.toLowerCase()}.${CSS.escape(el.className.split(' ').filter(Boolean).join('.'))}`;
        }
        return el.tagName.toLowerCase();
      }

      function collect(node) {
        if (!node || node.nodeType !== 1) return;
        const tag = node.tagName.toLowerCase();

        if (interactiveTags.has(tag) || node.getAttribute('role') === 'button' || node.getAttribute('role') === 'link') {
          const text = (node.textContent || '').trim().slice(0, 100);
          const key = `${tag}|${text}|${node.id || ''}|${node.name || ''}`;
          if (!seen.has(key)) {
            seen.add(key);
            const rect = node.getBoundingClientRect();
            const isVisible = rect.width > 0 && rect.height > 0;
            if (isVisible) {
              results.push({
                tag,
                selector: getSelector(node),
                text: text.slice(0, 80),
                placeholder: node.getAttribute('placeholder') || '',
                ariaLabel: node.getAttribute('aria-label') || '',
                name: node.name || '',
                id: node.id || '',
                type: node.getAttribute('type') || '',
                href: node.getAttribute('href') || '',
                role: node.getAttribute('role') || '',
              });
            }
          }
        }

        for (const child of node.children) {
          collect(child);
        }
      }

      collect(document.body);
      return results;
    });
  }

  async extractPageText() {
    return this.page.evaluate(() => {
      const body = document.body;
      if (!body) return '';
      return (body.innerText || '').trim().slice(0, 3000);
    });
  }

  async snapshot() {
    if (!this.page) return null;
    try {
      const url = this.page.url();
      const title = await this.page.title();
      const cookies = await this.page.context().cookies();
      return { url, title, cookies };
    } catch {
      return null;
    }
  }

  async restore(snapshot) {
    if (!snapshot || !this.page) return;
    try {
      await this.page.goto(snapshot.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
    } catch {
      try {
        await this.page.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: 10000 });
      } catch {}
    }
  }

  async tryExecute(step) {
    if (!this.page) return { success: false, error: 'No page available' };
    try {
      switch (step.type) {
        case 'navigate':
          await this.page.goto(step.target, { waitUntil: 'domcontentloaded' });
          break;
        case 'click':
          await this.page.locator(step.selector).click();
          break;
        case 'fill':
          await this.page.locator(step.selector).fill(step.value);
          break;
        case 'press_key':
          await this.page.keyboard.press(step.key);
          break;
        case 'select':
          await this.page.locator(step.selector).selectOption(step.option);
          break;
        case 'check':
          await this.page.locator(step.selector).check();
          break;
        case 'uncheck':
          await this.page.locator(step.selector).uncheck();
          break;
        case 'wait':
          await this.page.waitForTimeout(step.ms);
          break;
        case 'wait_for_text':
          await this.page.locator(`text=${step.text}`).waitFor();
          break;
        case 'assert_visible':
          await this.page.locator(step.selector).waitFor({ state: 'visible' });
          break;
        case 'assert_title':
          const title = await this.page.title();
          if (!title.includes(step.text)) throw new Error(`Expected title "${step.text}", got "${title}"`);
          break;
        case 'assert_title_contains':
          const title2 = await this.page.title();
          if (!title2.includes(step.text)) throw new Error(`Expected title to contain "${step.text}", got "${title2}"`);
          break;
        case 'screenshot':
          await this.page.screenshot({ path: `screenshot_${Date.now()}.png` });
          break;
        case 'scroll':
          await this.page.evaluate(() => window.scrollBy(0, window.innerHeight));
          break;
        case 'scroll_to':
          await this.page.locator(step.selector).scrollIntoViewIfNeeded();
          break;
        default:
          throw new Error(`Unknown step type: ${step.type}`);
      }
      await this.page.waitForTimeout(300);
      const info = await this.getPageInfo();
      return { success: true, pageInfo: info };
    } catch (err) {
      return { success: false, error: err.message || String(err) };
    }
  }

  async close() {
    if (this.browser) await this.browser.close();
  }
}

module.exports = BrowserController;
