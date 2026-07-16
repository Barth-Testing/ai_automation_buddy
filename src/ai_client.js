const http = require('http');

class AIClient {
  constructor(config) {
    this.endpoint = (config && config.endpoint) || 'http://localhost:11434';
    this.model = (config && config.model) || 'gemma4:26b-a4b-it-qat';
    this.enabled = config ? config.enabled !== false : true;
    this.timeout = (config && config.timeout) || 30000;
  }

  async interpret(userInput, pageInfo, elements) {
    if (!this.enabled) return null;

    const prompt = this._buildPrompt(userInput, pageInfo, elements);
    try {
      const text = await this._query(prompt);
      return this._parseResponse(text);
    } catch (err) {
      console.log(`  [AI] Error: ${err.message}`);
      return null;
    }
  }

  async reinterpret(userInput, pageInfo, elements, feedback) {
    if (!this.enabled) return null;

    const prompt = this._buildPrompt(userInput, pageInfo, elements, feedback);
    try {
      const text = await this._query(prompt);
      return this._parseResponse(text);
    } catch (err) {
      console.log(`  [AI] Error: ${err.message}`);
      return null;
    }
  }

  _buildPrompt(userInput, pageInfo, elements, feedback) {
    const elementsJson = JSON.stringify((elements || []).slice(0, 25), null, 2);

    let feedbackSection = '';
    if (feedback) {
      feedbackSection = ` Feedback: "${feedback}". Correct it.`;
    }

    return `Playwright step only. Types: navigate|click|fill|press_key|select|check|wait|assert_visible|assert_title|screenshot|scroll.
JSON only. CSS: prefer id, name, aria-label, placeholder.

URL:${pageInfo.url} Title:${pageInfo.title}
Elements:${elementsJson}
Request:"${userInput}"${feedbackSection}
{"type":"","selector":"","value":"","key":"","target":"","code":"","description":""}`;
  }

  _query(prompt) {
    return new Promise((resolve, reject) => {
      const url = new URL(this.endpoint);
      const body = JSON.stringify({
        model: this.model,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.1,
          top_p: 0.9,
        }
      });

      const options = {
        hostname: url.hostname,
        port: url.port || 11434,
        path: '/api/generate',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      };

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (res.statusCode !== 200) {
            reject(new Error(`Ollama returned ${res.statusCode}: ${data.slice(0, 200)}`));
            return;
          }
          try {
            const parsed = JSON.parse(data);
            resolve(parsed.response || '');
          } catch {
            reject(new Error('Failed to parse Ollama response JSON'));
          }
        });
      });

      req.setTimeout(this.timeout, () => { req.destroy(); reject(new Error('Ollama request timed out')); });
      req.on('error', reject);
      req.write(body);
      req.end();
    });
  }

  _parseResponse(text) {
    if (!text) return null;

    let json = text.trim();

    const jsonMatch = json.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (jsonMatch) json = jsonMatch[1].trim();

    const braceStart = json.indexOf('{');
    const braceEnd = json.lastIndexOf('}');
    const arrayStart = json.indexOf('[');
    const arrayEnd = json.lastIndexOf(']');

    if (arrayStart !== -1 && arrayEnd !== -1 && arrayEnd > arrayStart &&
        (braceStart === -1 || arrayStart < braceStart)) {
      json = json.slice(arrayStart, arrayEnd + 1);
    } else if (braceStart !== -1 && braceEnd !== -1 && braceEnd > braceStart) {
      json = json.slice(braceStart, braceEnd + 1);
    }

    try {
      const result = JSON.parse(json);

      if (Array.isArray(result)) {
        const codes = result.map(s => s.code).filter(Boolean);
        const last = result[result.length - 1] || {};
        return {
          type: last.type || 'raw',
          description: last.description || codes[0] || 'AI-generated step',
          code: codes.join('\n'),
          selector: last.selector || '',
          value: last.value || '',
          target: last.target || '',
          key: last.key || '',
        };
      }

      const step = {
        type: result.type || 'raw',
        description: result.description || result.code || 'AI-generated step',
        code: result.code || '',
        selector: result.selector || '',
        value: result.value || '',
      };

      if (step.type === 'navigate') step.target = result.target || '';
      if (step.type === 'press_key') step.key = result.key || 'Enter';
      if (step.type === 'select') step.option = result.option || '';
      if (step.type === 'wait') step.ms = parseInt(result.ms) || 1000;
      if (step.type === 'wait_for_text') step.text = result.text || '';
      if (step.type === 'assert_visible' || step.type === 'assert_title' || step.type === 'assert_title_contains') step.text = result.text || '';

      return step;
    } catch {
      return {
        type: 'raw',
        code: text,
        description: 'AI-generated raw step',
      };
    }
  }

  async healthCheck() {
    try {
      const text = await this._query('Respond with just the word: ok');
      return text ? text.includes('ok') : false;
    } catch {
      return false;
    }
  }
}

module.exports = AIClient;
