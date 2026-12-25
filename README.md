<div align="center">

<b>English</b> · <a href="docs/README.pl.md">Polski</a>

<img src="docs/img/banner.png" alt="Hopla: drop a file, scan the code, it is on your phone">

### Move files between your PC and your phone. For Windows.

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0A84FF?style=flat-square) ![Electron](https://img.shields.io/badge/Electron-45-6DB6FF?style=flat-square) [![Tests](https://img.shields.io/github/actions/workflow/status/awuu/hopla/test.yml?branch=main&style=flat-square&label=tests)](https://github.com/awuu/hopla/actions/workflows/test.yml) [![MIT](https://img.shields.io/badge/MIT-FF9F0A?style=flat-square)](LICENSE)

**A small glass pill sits at the top of your screen. Drop a file on it, scan the QR code, download the file in your phone’s browser.**
It works the other way too. No account, no cloud, and nothing to install on the phone.

<a href="#install">Install</a> · <a href="#send">Send to phone</a> · <a href="#receive">Send to PC</a> · <a href="#connect">Phone not connecting?</a> · <a href="#how">How it works</a> · <a href="#security">Security</a> · <a href="#faq">FAQ</a> · <a href="#develop">Develop</a>

<img src="docs/img/hop.gif" width="440" alt="A file dropped on the pill bounces off a trampoline into a phone, then the QR code appears">

</div>

<a id="send"></a>

## From PC to phone

<table><tr>
<td width="50%" align="center" valign="top"><img src="docs/img/zone.png" alt="The pill opens when you drag a file over it"><br><b>1. Drop</b><br><sub>Drag one or more files onto the pill. It opens up and shows where to let go.</sub></td>
<td width="50%" align="center" valign="top"><img src="docs/img/pill.png" alt="The pill on the desktop"><br><b>Out of the way</b><br><sub>The rest of the time it is just a pill. Put it on the left, in the center or on the right, or hide it in the tray.</sub></td>
</tr><tr>
<td width="50%" align="center" valign="top"><img src="docs/img/code.png" alt="QR code in the open panel"><br><b>2. Scan</b><br><sub>Point the phone’s camera at the code. The link works for 10 minutes.</sub></td>
<td width="50%" align="center" valign="top"><img src="docs/img/phone-files.png" alt="List of files on the phone"><br><b>3. Download</b><br><sub>Pick the files you want. Drop more on the pill and they show up here without scanning again.</sub></td>
</tr></table>

<a id="receive"></a>

## From phone to PC

<table><tr>
<td width="50%" align="center" valign="top"><img src="docs/img/phone-sent.png" alt="Files sent from the phone"><br><b>Send to computer</b><br><sub>The same page sends photos, videos and any other file, with progress, cancel and retry.</sub></td>
<td width="50%" align="center" valign="top"><img src="docs/img/connected.png" alt="Files received on the computer"><br><b>Straight to a folder</b><br><sub>Files land in <code>Downloads\Hopla</code>. Existing files are never overwritten: you get <code>photo (1).jpg</code>.</sub></td>
</tr><tr>
<td width="50%" align="center" valign="top"><img src="docs/img/menu.png" alt="Menu of the pill"><br><b>Nothing to send?</b><br><sub>Click the pill and choose <b>Receive from phone</b>. You get a code without picking any file.</sub></td>
<td width="50%" align="center" valign="top"><img src="docs/img/phone-ended.png" alt="Message about an expired link"><br><b>Clear when it is over</b><br><sub>When you end the session or the link expires, the phone says so and tells you what to do.</sub></td>
</tr></table>

- **Big files:** data is streamed, so the size of the file does not fill up memory
- **Keyboard:** every button works without a mouse, <kbd>Esc</kbd> closes the panel
- **Language:** English and Polish, picked from your system
- **Less motion:** the animation is skipped if you turned animations off in Windows

<a id="install"></a>

## Install

1. Download **[Hopla-Setup.exe](https://github.com/awuu/hopla/releases/latest)** and run it.
2. Drop a file on the pill. The first time, Windows Firewall asks for permission. Choose **Allow**, and tick public networks too if your home Wi-Fi is marked as public.

Prefer not to install? **Hopla-Portable.exe** on the same page runs on its own.

The files have no paid publisher certificate, so SmartScreen may show an “unknown publisher” warning. Choose **More info → Run anyway** if you trust the source. GitHub builds them from the code in this repository ([workflow](.github/workflows/release.yml)), and `SHA256SUMS.txt` holds the checksums.

<a id="connect"></a>

## Phone not connecting?

<table><tr>
<td width="50%" align="center" valign="top"><img src="docs/img/help.png" alt="Tips in the panel"></td>
<td width="50%" valign="top">

Hopla opens these tips by itself if the phone stays silent for 30 seconds.

- Put both devices on the **same Wi-Fi** and turn off the VPN on the phone.
- In Windows Security, open **Allow an app through firewall** and tick Hopla for both network types.
- **Guest, hotel and office networks** often block devices from seeing each other. A hotspot from the phone helps.
- Several network cards? Hopla skips VPN, WSL, Hyper-V and VirtualBox. You can also pick the address yourself.

</td>
</tr></table>

<a id="how"></a>

## How it works

```mermaid
flowchart LR
  A[Pill<br>Electron window] -- file paths --> B[Main process]
  B -- starts and stops --> C[HTTP server<br>node:http]
  C -- page, downloads --> D[Phone browser]
  D -- uploads --> C
  C -- temp file, then rename --> E[Downloads\Hopla]
```

| Decision | Why |
| --- | --- |
| The server uses only Node.js built-ins and knows nothing about Electron | It can be tested with plain `npm test` |
| Uploads go to a `.part` file and are renamed at the end | A broken transfer never looks like a finished file |
| A free name is reserved with the `wx` flag | Checking and creating is one step, so two uploads cannot take the same name |
| Node’s 5-minute request limit is replaced by a 2-minute idle limit | A long video gets through, a dead connection does not hang |
| The glass is two windows | Windows blurs only nearly square windows, so a blurred one lies under the rounded one |

<a id="security"></a>

## Security

**Traffic on your local network is plain HTTP. It is not encrypted.** Someone on the same Wi-Fi who can capture traffic could read the files. Use Hopla on a network you trust.

What protects you:

- Every link has a random 192-bit token. A wrong or expired one gets a 404.
- The server runs only while a link is active, and only on the chosen network address.
- The phone sees names and sizes, never paths on your disk.
- Names from the phone are cleaned: no paths, no `..`, no names reserved by Windows such as `CON`.
- The window runs sandboxed, with context isolation and a strict Content Security Policy.
- Hopla has no account, no tracking and no server of its own.

Anyone who has the link can use it until it ends, so do not share the code with people you do not trust.

<a id="faq"></a>

## FAQ

<details>
<summary><b>Does the phone need an app?</b></summary>

No. It only needs a camera that reads QR codes and a browser.

</details>

<details>
<summary><b>Can I send a folder?</b></summary>

Not directly. Zip it first and drop the ZIP.

</details>

<details>
<summary><b>Where is the pill after I hide it?</b></summary>

In the tray, next to the clock. Click the Hopla icon to bring it back. Right-click it to change the folder or position, start Hopla with Windows, or quit.

</details>

<details>
<summary><b>Why is there no blur on my computer?</b></summary>

Windows can blur what is behind a window since Windows 11 22H2. On older versions the pill is almost white, so the text stays readable. The blur also turns off with <b>Transparency effects</b> in Windows settings.

</details>

<details>
<summary><b>Does it work on Mac or Linux?</b></summary>

Not yet.

</details>

<a id="develop"></a>

## Develop

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm start          # run the app
npm test           # run the tests
npm run build      # build both .exe files into dist/
node scripts/share.js photo.jpg    # try only the server, QR code in the terminal
```

License: [MIT](LICENSE). You may use, change and share it.
