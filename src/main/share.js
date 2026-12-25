'use strict';

const fs = require('node:fs');
const QRCode = require('qrcode');
const { createHoplaServer } = require('../server/server');
const { listAddresses, pickAddress } = require('../server/network');

const MAX_TRANSFERS = 20;

// Stan udostępniania. Pigułka tylko go rysuje, a wszystkie decyzje zapadają tutaj.
class Share {
  #settings;
  #onChange;
  #server = null;
  #session = null;
  #paths = [];
  #host = null;
  #transfers = [];
  #phoneSeen = false;
  #notice = null;
  #pending = null;

  constructor({ settings, onChange }) {
    this.#settings = settings;
    this.#onChange = onChange;
  }

  // To widzi interfejs. Ścieżki z dysku zostają w procesie głównym.
  get state() {
    return {
      askFirewall: this.#pending !== null,
      notice: this.#notice,
      session: this.#session,
      phoneSeen: this.#phoneSeen,
      transfers: this.#transfers.map(({ path, server, ...rest }) => ({
        ...rest,
        current: server === this.#server,
      })),
      host: this.#host,
      addresses: listAddresses(),
    };
  }

  #set(notice = null) {
    this.#notice = notice;
    this.#onChange();
  }

  // Pusta lista ścieżek znaczy: chcę tylko odebrać coś z telefonu.
  async share(droppedPaths) {
    const paths = await onlyFiles(droppedPaths);
    if (droppedPaths.length > 0 && paths.length === 0) return this.#set('folder');
    const notice = paths.length < droppedPaths.length ? 'someFolders' : null;

    // Zanim Windows pokaże okno zapory, pigułka tłumaczy, o co zapyta.
    if (!this.#settings.firewallExplained) {
      this.#pending = [...(this.#pending ?? []), ...paths];
      return this.#set(notice);
    }

    if (this.#session) {
      const added = await this.#server.addFiles(this.#session.token, paths);
      if (added) {
        this.#paths.push(...paths);
        this.#session.files.push(...added);
        return this.#set(notice);
      }
    }
    await this.#open(paths, notice);
  }

  async acceptFirewall() {
    const paths = this.#pending;
    if (!paths) return;
    this.#pending = null;
    await this.#open(paths);
  }

  async setHost(address) {
    if (!this.#session || address === this.#host) return;
    if (!listAddresses().some((entry) => entry.address === address)) return;
    this.#host = address;
    const paths = this.#paths;
    this.#close();
    await this.#open(paths);
  }

  end() {
    this.#pending = null;
    this.#close();
    this.#set();
  }

  dismissNotice() {
    this.#set();
  }

  receivedPath(id) {
    return this.#transfers.find((transfer) => transfer.id === id)?.path;
  }

  // Przy wyjściu z programu przerywamy wszystko od razu.
  stop() {
    this.#server?.stop();
  }

  #close() {
    const { token } = this.#session ?? {};
    this.#session = null;
    if (token) this.#server.closeSession(token);
  }

  async #open(paths, notice = null) {
    const known = listAddresses().some((entry) => entry.address === this.#host);
    const host = known ? this.#host : pickAddress();
    if (!host) return this.#set('noNetwork');

    // Nowy link to nowy serwer. Stary może w tle dokończyć swoje transfery.
    const server = createHoplaServer({
      host,
      saveDir: this.#settings.saveDir,
      onPhone: () => {
        if (this.#server !== server || this.#phoneSeen) return;
        this.#phoneSeen = true;
        this.#onChange();
      },
      onTransfer: (transfer) => this.#track(server, transfer),
      onEnd: () => {
        // Sesja skończyła się sama, czyli minęło 10 minut.
        if (this.#server !== server || !this.#session) return;
        this.#session = null;
        this.#set('expired');
      },
    });
    this.#server = server;
    try {
      const { token, url, expiresAt, files } = await server.openSession(paths);
      const qr = await QRCode.toDataURL(url, {
        width: 464,
        margin: 2,
        color: { dark: '#141B3CFF', light: '#FFFFFFFF' },
      });
      if (this.#server !== server) return server.closeSession(token);
      this.#host = host;
      this.#paths = paths;
      this.#phoneSeen = false;
      this.#transfers = this.#transfers.filter((transfer) => transfer.state === 'active');
      this.#session = { token, url, expiresAt, files, qr };
      this.#set(notice);
    } catch (error) {
      console.error('Nie udało się utworzyć linku:', error.message);
      server.stop();
      this.#set('failed');
    }
  }

  #track(server, transfer) {
    // Każdy serwer numeruje od 1, więc dokładamy numer serwera.
    const id = `${serverId(server)}-${transfer.id}`;
    const old = this.#transfers.find((entry) => entry.id === id);
    if (old) Object.assign(old, transfer, { id });
    else this.#transfers = [{ ...transfer, id, server }, ...this.#transfers].slice(0, MAX_TRANSFERS);
    this.#onChange();
  }
}

const serverIds = new WeakMap();
let nextServerId = 1;
function serverId(server) {
  if (!serverIds.has(server)) serverIds.set(server, nextServerId++);
  return serverIds.get(server);
}

async function onlyFiles(paths) {
  const checks = await Promise.all(
    paths.map((path) => fs.promises.stat(path).then((stat) => stat.isFile(), () => false)),
  );
  return paths.filter((path, index) => checks[index]);
}

module.exports = { Share };
