class Session {
  constructor() {
    this.steps = [];
    this.currentUrl = 'about:blank';
    this.currentTitle = '';
    this.lastAcceptedSnapshot = { url: 'about:blank', title: '' };
  }

  updatePageInfo(url, title) {
    this.currentUrl = url;
    this.currentTitle = title;
  }

  addStep(step) {
    this.steps.push({ ...step, order: this.steps.length + 1 });
    return this.steps.length;
  }

  setLastAcceptedSnapshot(url, title) {
    this.lastAcceptedSnapshot = { url, title };
  }

  getLastAcceptedSnapshot() {
    return this.lastAcceptedSnapshot;
  }

  syncAcceptedState() {
    this.lastAcceptedSnapshot = { url: this.currentUrl, title: this.currentTitle };
  }

  undo() {
    const removed = this.steps.pop();
    if (this.steps.length === 0) {
      this.lastAcceptedSnapshot = { url: 'about:blank', title: '' };
    }
    return removed;
  }

  reset() {
    this.steps = [];
    this.currentUrl = 'about:blank';
    this.currentTitle = '';
    this.lastAcceptedSnapshot = { url: 'about:blank', title: '' };
  }

  getAllSteps() {
    return [...this.steps];
  }

  getStepCount() {
    return this.steps.length;
  }

  getLastStep() {
    return this.steps[this.steps.length - 1] || null;
  }

  getSummary() {
    return this.steps.map((s, i) =>
      `  ${i + 1}. ${s.description}`
    ).join('\n');
  }

  toJSON() {
    return {
      steps: this.steps,
      currentUrl: this.currentUrl,
      currentTitle: this.currentTitle,
      lastAcceptedSnapshot: this.lastAcceptedSnapshot,
    };
  }

  static fromJSON(data) {
    const s = new Session();
    s.steps = data.steps || [];
    s.currentUrl = data.currentUrl || '';
    s.currentTitle = data.currentTitle || '';
    s.lastAcceptedSnapshot = data.lastAcceptedSnapshot || { url: '', title: '' };
    return s;
  }
}

module.exports = Session;
