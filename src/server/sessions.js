'use strict';

const crypto = require('node:crypto');

const TEN_MINUTES = 10 * 60 * 1000;

// Sesja = jeden link dla telefonu. Kto zna token, ten ma dostęp,
// dlatego token jest długi i losowy (24 bajty = 192 bity).
class SessionStore {
  #sessions = new Map();
  #ttlMs;
  #now;
  #onEmpty;

  constructor({ ttlMs = TEN_MINUTES, now = Date.now, onEmpty = () => {} } = {}) {
    this.#ttlMs = ttlMs;
    this.#now = now;
    this.#onEmpty = onEmpty;
  }

  create(files = []) {
    const token = crypto.randomBytes(24).toString('base64url');
    const session = {
      token,
      expiresAt: this.#now() + this.#ttlMs,
      files: new Map(files.map((file) => [file.id, file])),
      timer: setTimeout(() => this.close(token), this.#ttlMs),
    };
    this.#sessions.set(token, session);
    return session;
  }

  // Zwraca sesję albo undefined, gdy token jest zły lub wygasł.
  // Godzinę sprawdzamy tu osobno, bo gdy laptop śpi, timer może się spóźnić.
  get(token) {
    const session = this.#sessions.get(token);
    if (session && this.#now() >= session.expiresAt) {
      this.close(token);
      return undefined;
    }
    return session;
  }

  // Dokłada pliki do istniejącego linku. Telefon zobaczy je bez skanowania od nowa.
  addFiles(token, files) {
    const session = this.get(token);
    if (!session) return false;
    for (const file of files) session.files.set(file.id, file);
    return true;
  }

  close(token) {
    const session = this.#sessions.get(token);
    if (!session) return;
    clearTimeout(session.timer);
    this.#sessions.delete(token);
    if (this.#sessions.size === 0) this.#onEmpty();
  }

  closeAll() {
    for (const token of [...this.#sessions.keys()]) this.close(token);
  }
}

module.exports = { SessionStore };
