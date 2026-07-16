class Analyzer {
  async analyze(page) {
    const elements = await this.extractElements(page);
    const pageText = await this.extractPageText(page);
    return { elements, pageText };
  }

  async extractElements(page) {
    return page.evaluate(() => {
      const results = [];
      const seen = new Set();

      function getSelector(el) {
        if (el.id) return `#${CSS.escape(el.id)}`;
        if (el.getAttribute('data-testid')) return `[data-testid="${el.getAttribute('data-testid')}"]`;
        if (el.name) return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.name)}"]`;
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
        if (el.className && typeof el.className === 'string' && el.className.trim()) {
          const classes = el.className.trim().split(/\s+/).map(c => CSS.escape(c)).join('.');
          return `${el.tagName.toLowerCase()}.${classes}`;
        }
        return el.tagName.toLowerCase();
      }

      function collect(node) {
        if (!node || node.nodeType !== 1) return;
        const tag = node.tagName.toLowerCase();

        const isInteractive = new Set([
          'a', 'button', 'input', 'select', 'textarea', 'label',
        ]).has(tag) || ['button', 'link', 'checkbox', 'radio', 'menuitem'].includes(
          node.getAttribute('role') || ''
        );

        if (isInteractive) {
          const text = (node.textContent || '').trim().slice(0, 100);
          const key = `${tag}|${text}|${node.id || ''}|${node.name || ''}`;
          if (!seen.has(key)) {
            seen.add(key);
            const rect = node.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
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
                value: node.value || '',
              });
            }
          }
        }

        for (const child of node.children) {
          collect(child);
        }
      }

      if (document.body) collect(document.body);
      return results;
    });
  }

  async extractPageText(page) {
    return page.evaluate(() => {
      return (document.body?.innerText || '').trim().slice(0, 3000);
    });
  }

  findBestMatch(elements, query, preferredType) {
    if (!elements.length) return null;
    const q = query.toLowerCase();

    const scored = elements.map(el => {
      let score = 0;
      const text = (el.text || '').toLowerCase();
      const placeholder = (el.placeholder || '').toLowerCase();
      const ariaLabel = (el.ariaLabel || '').toLowerCase();
      const name = (el.name || '').toLowerCase();
      const id = (el.id || '').toLowerCase();
      const type = (el.type || '').toLowerCase();
      const role = (el.role || '').toLowerCase();
      const tag = (el.tag || '').toLowerCase();

      const allText = [text, placeholder, ariaLabel, name, id].join(' ');

      if (allText === q) score += 200;
      else if (allText.includes(q)) score += 100;

      const qWords = q.split(/\s+/).filter(w => w.length > 1);
      for (const word of qWords) {
        if (allText.includes(word)) score += 30;
        if (text.includes(word)) score += 15;
        if (placeholder.includes(word)) score += 12;
        if (ariaLabel.includes(word)) score += 10;
        if (name.includes(word)) score += 8;
      }

      if (preferredType === 'input' && ['input', 'textarea', 'select'].includes(tag)) score += 50;
      if (preferredType === 'button' && ['button', 'a'].includes(tag)) score += 50;
      if (preferredType === 'link' && tag === 'a') score += 50;
      if (preferredType === 'clickable' && ['button', 'a', 'input'].includes(tag) && ['submit', 'button'].includes(type)) score += 30;

      if (type === 'submit' && (q.includes('search') || q.includes('submit') || q.includes('go'))) score += 40;
      if (type === 'search') score += 25;
      if (type === 'email') score += 15;
      if (type === 'password') score += 15;

      return { element: el, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored[0].score > 0 ? scored[0].element : null;
  }

  findInputField(elements, query) {
    const inputs = elements.filter(e =>
      ['input', 'textarea'].includes(e.tag) &&
      !['submit', 'button', 'checkbox', 'radio', 'hidden'].includes(e.type)
    );
    const match = this.findBestMatch(inputs, query, 'input');
    if (match) return match;

    if (inputs.length === 1) return inputs[0];
    return inputs.length > 0 ? inputs[0] : null;
  }

  findButton(elements, query) {
    const buttons = elements.filter(e =>
      ['button', 'a'].includes(e.tag) ||
      ['button', 'submit'].includes(e.type) ||
      ['button'].includes(e.role)
    );
    return this.findBestMatch(buttons, query, 'button') || buttons[0];
  }

  findLink(elements, query) {
    const links = elements.filter(e => e.tag === 'a' && e.href);
    return this.findBestMatch(links, query, 'link');
  }
}

module.exports = Analyzer;
