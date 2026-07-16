const Analyzer = require('./analyzer');

class Interpreter {
  constructor(aiClient) {
    this.analyzer = new Analyzer();
    this.aiClient = aiClient || null;
    this.lastFeedback = null;
    this.lastPageInfo = null;
    this.lastElements = null;
  }

  setPageContext(pageInfo, elements) {
    this.lastPageInfo = pageInfo;
    this.lastElements = elements;
  }

  async interpret(userInput, page, elements, pageInfo) {
    this.lastFeedback = null;
    if (pageInfo) this.lastPageInfo = pageInfo;
    if (elements) this.lastElements = elements;
    const input = userInput.trim();

    const ruleResult = this._ruleBasedInterpret(input, elements);
    if (ruleResult) return ruleResult;

    if (this.aiClient) {
      console.log('  [AI] Interpreting with AI...');
      const aiResult = await this.aiClient.interpret(
        input,
        this.lastPageInfo || { url: '', title: '' },
        this.lastElements || []
      );
      if (aiResult) {
        console.log(`  [AI] Generated: ${aiResult.description}`);
        return aiResult;
      }
    }

    return this._handleRawCode(input);
  }

  async reinterpret(userInput, page, elements, feedback, pageInfo) {
    this.lastFeedback = feedback;
    if (pageInfo) this.lastPageInfo = pageInfo;
    if (elements) this.lastElements = elements;
    const fb = (feedback || '').toLowerCase();

    const explicitMatch = fb.match(/(?:selector|use|try)\s+(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/i);
    if (explicitMatch) {
      const sel = explicitMatch[1] || explicitMatch[2] || explicitMatch[3];
      return this._interpretWithSelector(userInput, sel, elements);
    }

    if (fb.includes('enter') || fb.includes('return')) {
      return this._modifyToPressEnter(userInput, elements);
    }

    if (fb.includes('click') && userInput.match(/^(?:type|enter|fill)/i)) {
      return this._modifyToClickButton(userInput, elements);
    }

    if (this.aiClient) {
      console.log('  [AI] Reinterpreting with AI...');
      const aiResult = await this.aiClient.reinterpret(
        userInput,
        this.lastPageInfo || { url: '', title: '' },
        this.lastElements || [],
        feedback
      );
      if (aiResult) {
        console.log(`  [AI] Generated: ${aiResult.description}`);
        return aiResult;
      }
    }

    return this.interpret(fb, page, elements);
  }

  _ruleBasedInterpret(input, elements) {
    const navMatch = input.match(/^(?:open|go to|navigate to?)\s+(.+)$/i);
    if (navMatch) return this._handleNavigate(navMatch[1].trim());

    const fillMatch = input.match(/^(?:type|enter|fill|input)\s+(?:"([^"]*)"|'([^']*)'|(\S+))\s+(?:into|in)\s+(?:the\s+)?(?:field\s+)?(.+)$/i);
    if (fillMatch) {
      const value = fillMatch[1] || fillMatch[2] || fillMatch[3];
      const target = fillMatch[4].trim();
      return this._handleFill(target, value, elements);
    }

    const fillSimpleMatch = input.match(/^(?:type|enter|fill|input)\s+(?:"([^"]*)"|'([^']*)'|(\S+))\s*$/i);
    if (fillSimpleMatch && elements) {
      const value = fillSimpleMatch[1] || fillSimpleMatch[2] || fillSimpleMatch[3];
      return this._handleFillToFirstInput(value, elements);
    }

    const clickMatch = input.match(/^(?:click|press|tap|select)\s+(?:on\s+)?(?:the\s+)?(?:link\s+|button\s+)?(?:"([^"]*)"|'([^']*)'|(.+))$/i);
    if (clickMatch) {
      const target = clickMatch[1] || clickMatch[2] || clickMatch[3];
      return this._handleClick(target.trim(), elements);
    }

    const pressKeyMatch = input.match(/^press\s+(?:the\s+)?(?:"([^"]*)"|'([^']*)'|(.+))\s*$/i);
    if (pressKeyMatch) {
      const key = pressKeyMatch[1] || pressKeyMatch[2] || pressKeyMatch[3];
      return this._handlePressKey(key.trim());
    }

    const selectMatch = input.match(/^select\s+(?:"([^"]*)"|'([^']*)'|(\S+))\s+(?:from\s+)?(?:the\s+)?(?:"([^"]*)"|'([^']*)'|(.+))$/i);
    if (selectMatch) {
      const option = selectMatch[1] || selectMatch[2] || selectMatch[3];
      const target = selectMatch[4] || selectMatch[5] || selectMatch[6];
      return this._handleSelect(target.trim(), option.trim(), elements);
    }

    const checkMatch = input.match(/^(?:check|uncheck)\s+(?:the\s+)?(?:"([^"]*)"|'([^']*)'|(.+))$/i);
    if (checkMatch) {
      const target = checkMatch[1] || checkMatch[2] || checkMatch[3];
      const doCheck = input.toLowerCase().startsWith('check');
      return this._handleCheck(target.trim(), doCheck, elements);
    }

    const waitMatch = input.match(/^wait\s+(?:"([^"]*)"|'([^']*)'|(\d+))\s*(?:seconds?|sec|s)?$/i);
    if (waitMatch) {
      const val = waitMatch[1] || waitMatch[2] || waitMatch[3];
      const ms = parseInt(val) * 1000;
      if (!isNaN(ms)) return this._handleWait(ms);
      return this._handleWaitForText(val, elements);
    }

    const assertVisibleMatch = input.match(/^(?:verify|assert|check)\s+(?:that\s+)?(?:"([^"]*)"|'([^']*)'|(.+?))\s+(?:is\s+)?visible/i);
    if (assertVisibleMatch) {
      const target = assertVisibleMatch[1] || assertVisibleMatch[2] || assertVisibleMatch[3];
      return this._handleAssertVisible(target.trim(), elements);
    }

    const assertTitleMatch = input.match(/^(?:verify|assert|check)\s+(?:that\s+)?(?:the\s+)?title\s+(?:is|contains)\s+(?:"([^"]*)"|'([^']*)'|(.+))$/i);
    if (assertTitleMatch) {
      const text = assertTitleMatch[1] || assertTitleMatch[2] || assertTitleMatch[3];
      if (input.includes('contains')) return this._handleAssertTitleContains(text.trim());
      return this._handleAssertTitle(text.trim());
    }

    const screenshotMatch = input.match(/^(?:take\s+)?(?:a\s+)?screenshot/i);
    if (screenshotMatch) return this._handleScreenshot();

    const scrollMatch = input.match(/^scroll\s+(?:down|up|to\s+(.+))$/i);
    if (scrollMatch) {
      if (scrollMatch[1]) return this._handleScrollTo(scrollMatch[1].trim(), elements);
      return this._handleScroll();
    }

    return null;
  }

  _handleNavigate(target) {
    const url = target.startsWith('http://') || target.startsWith('https://')
      ? target : `https://${target}`;
    return {
      type: 'navigate',
      target: url,
      description: `Open ${url}`,
      code: `await page.goto('${url.replace(/'/g, "\\'")}');`,
      prompt: `Navigate to ${url}`,
    };
  }

  _handleFill(target, value, elements) {
    const el = elements ? this.analyzer.findInputField(elements, target) : null;
    const selector = el ? el.selector : this._guessSelector(target);
    const safeValue = value.replace(/'/g, "\\'");
    return {
      type: 'fill',
      target: target,
      value: value,
      selector: selector,
      description: `Fill "${value}" into ${target}`,
      code: `await page.locator('${selector}').fill('${safeValue}');`,
      prompt: `Fill field "${target}" with "${value}"`,
      element: el,
    };
  }

  _handleFillToFirstInput(value, elements) {
    const el = elements ? this.analyzer.findInputField(elements, '') : null;
    const selector = el ? el.selector : 'input:not([type="hidden"]):not([type="submit"])';
    const safeValue = value.replace(/'/g, "\\'");
    return {
      type: 'fill',
      target: 'input field',
      value: value,
      selector: selector,
      description: `Fill "${value}" into input field`,
      code: `await page.locator('${selector}').first().fill('${safeValue}');`,
      prompt: `Fill "${value}"`,
      element: el,
    };
  }

  _handleClick(target, elements) {
    const el = elements
      ? (this.analyzer.findButton(elements, target) || this.analyzer.findLink(elements, target))
      : null;
    const selector = el ? el.selector : this._guessSelector(target);

    return {
      type: 'click',
      target: target,
      selector: selector,
      description: `Click "${target}"`,
      code: `await page.locator('${selector}').click();`,
      prompt: `Click ${target}`,
      element: el,
    };
  }

  _handlePressKey(key) {
    const keyMap = {
      'enter': 'Enter', 'return': 'Enter', 'tab': 'Tab', 'escape': 'Escape',
      'esc': 'Escape', 'up': 'ArrowUp', 'down': 'ArrowDown', 'left': 'ArrowLeft',
      'right': 'ArrowRight', 'delete': 'Delete', 'backspace': 'Backspace',
      'space': ' ', 'home': 'Home', 'end': 'End',
    };
    const mapped = keyMap[key.toLowerCase()] || key;
    const escaped = mapped.replace(/'/g, "\\'");
    return {
      type: 'press_key',
      key: mapped,
      description: `Press "${mapped}"`,
      code: `await page.keyboard.press('${escaped}');`,
      prompt: `Press ${mapped}`,
    };
  }

  _handleSelect(target, option, elements) {
    const el = elements
      ? this.analyzer.findBestMatch(elements.filter(e => e.tag === 'select'), target)
      : null;
    const selector = el ? el.selector : this._guessSelector(target);
    const safeOption = option.replace(/'/g, "\\'");
    return {
      type: 'select',
      target: target,
      option: option,
      selector: selector,
      description: `Select "${option}" from ${target}`,
      code: `await page.locator('${selector}').selectOption('${safeOption}');`,
      prompt: `Select "${option}" from ${target}`,
      element: el,
    };
  }

  _handleCheck(target, doCheck, elements) {
    const el = elements ? this.analyzer.findBestMatch(elements, target) : null;
    const selector = el ? el.selector : this._guessSelector(target);
    const action = doCheck ? 'check' : 'uncheck';
    return {
      type: action,
      target: target,
      selector: selector,
      description: `${doCheck ? 'Check' : 'Uncheck'} "${target}"`,
      code: `await page.locator('${selector}').${action}();`,
      prompt: `${doCheck ? 'Check' : 'Uncheck'} ${target}`,
      element: el,
    };
  }

  _handleWait(ms) {
    return {
      type: 'wait',
      ms: ms,
      description: `Wait ${ms / 1000}s`,
      code: `await page.waitForTimeout(${ms});`,
      prompt: `Wait ${ms / 1000} seconds`,
    };
  }

  _handleWaitForText(text, elements) {
    return {
      type: 'wait_for_text',
      text: text,
      description: `Wait for "${text}" to appear`,
      code: `await page.locator('text=${text.replace(/'/g, "\\'")}').waitFor();`,
      prompt: `Wait for "${text}"`,
    };
  }

  _handleAssertVisible(target, elements) {
    const el = elements ? this.analyzer.findBestMatch(elements, target) : null;
    const selector = el ? el.selector : this._guessSelector(target);
    return {
      type: 'assert_visible',
      target: target,
      selector: selector,
      description: `Verify "${target}" is visible`,
      code: `await expect(page.locator('${selector}')).toBeVisible();`,
      prompt: `Assert "${target}" is visible`,
      element: el,
    };
  }

  _handleAssertTitle(text) {
    const escaped = text.replace(/'/g, "\\'");
    return {
      type: 'assert_title',
      text: text,
      description: `Verify page title is "${text}"`,
      code: `await expect(page).toHaveTitle('${escaped}');`,
      prompt: `Assert title is "${text}"`,
    };
  }

  _handleAssertTitleContains(text) {
    const escaped = text.replace(/'/g, "\\'");
    return {
      type: 'assert_title_contains',
      text: text,
      description: `Verify title contains "${text}"`,
      code: `await expect(page).toHaveTitle(/${escaped}/);`,
      prompt: `Assert title contains "${text}"`,
    };
  }

  _handleScreenshot() {
    return {
      type: 'screenshot',
      description: 'Take a screenshot',
      code: `await page.screenshot({ path: 'screenshot.png', fullPage: true });`,
      prompt: 'Take a screenshot',
    };
  }

  _handleScroll() {
    return {
      type: 'scroll',
      description: 'Scroll down',
      code: `await page.evaluate(() => window.scrollBy(0, window.innerHeight));`,
      prompt: 'Scroll down',
    };
  }

  _handleScrollTo(target, elements) {
    const el = elements ? this.analyzer.findBestMatch(elements, target) : null;
    const selector = el ? el.selector : this._guessSelector(target);
    return {
      type: 'scroll_to',
      target: target,
      selector: selector,
      description: `Scroll to "${target}"`,
      code: `await page.locator('${selector}').scrollIntoViewIfNeeded();`,
      prompt: `Scroll to ${target}`,
      element: el,
    };
  }

  _handleRawCode(input) {
    if (input.startsWith('page.') || input.startsWith('await ')) {
      return {
        type: 'raw',
        raw: input,
        description: `Execute: ${input.slice(0, 60)}`,
        code: input.startsWith('await ') ? input : `await ${input}`,
        prompt: `Execute raw command`,
      };
    }
    return null;
  }

  _handleInterpretWithSelector(userInput, selector, elements) {
    const input = userInput.toLowerCase();
    if (input.startsWith('type') || input.startsWith('fill') || input.startsWith('enter')) {
      const valMatch = userInput.match(/(?:"([^"]*)"|'([^']*)')/);
      const value = valMatch ? (valMatch[1] || valMatch[2]) : '';
      const safeValue = value.replace(/'/g, "\\'");
      return {
        type: 'fill',
        target: selector,
        value: value,
        selector: selector,
        description: `Fill "${value}" into ${selector}`,
        code: `await page.locator('${selector}').fill('${safeValue}');`,
        prompt: `Fill "${value}" using selector ${selector}`,
      };
    }
    return {
      type: 'click',
      target: selector,
      selector: selector,
      description: `Click ${selector}`,
      code: `await page.locator('${selector}').click();`,
      prompt: `Click using selector ${selector}`,
    };
  }

  _modifyToPressEnter(userInput, elements) {
    const result = this.interpret(userInput, null, elements);
    if (result) {
      result.code = `${result.code}\nawait page.keyboard.press('Enter');`;
      result.description += ' (press Enter)';
    }
    return result;
  }

  _modifyToClickButton(userInput, elements) {
    const result = this.interpret(userInput, null, elements);
    if (result && elements) {
      const btn = this.analyzer.findButton(elements, 'search');
      if (btn) {
        result.code = `${result.code}\nawait page.locator('${btn.selector}').click();`;
        result.description += ' then click button';
      }
    }
    return result;
  }

  _guessSelector(text) {
    const clean = text.replace(/['"]/g, '').trim();
    if (clean.startsWith('#') || clean.startsWith('.') || clean.startsWith('[')) return clean;
    return `text=${clean.replace(/'/g, "\\'")}`;
  }
}

module.exports = Interpreter;
