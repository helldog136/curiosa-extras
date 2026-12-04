# On-screen chat

Shows the chat of your Twitch channel in OBS, at any size, and, if you turn it on, on a page for phones. Messages removed by moderation disappear in less than three seconds.

## What you need

The **Twitch bot** module (works with 1.26.0; 1.26.1 or later for the page to tell the state of the sharing), with « Make the chat available to other modules » ticked in its settings. That setting is off by default. Without it the chat stays empty, and the page of this module says why, in one line with one link:

- Bot not installed: « Not configured », with « Add the Twitch bot » (the module's page in the catalogue).
- Bot installed, sharing off: « Not configured », with « Open the Twitch bot ».
- Sharing on but a problem on the way (permission missing, Twitch not answering…): « Degraded », with the reason and the link to the bot.
- Everything in place: « Configured », the pill, « Messages received from … » and a link « Open the Twitch bot ».
- A Twitch bot module that is installed but has no active copy counts as not installed: the link then opens its page in the catalogue.

The state is the one the bot gives in `chat.status`. If the list of installed modules cannot be read, the page does not claim the bot is missing: it shows what the bot says.

## How to use it

Nothing about the look or the size is saved in Curiosa: the page of this module is a **link generator**. You choose the options, you copy one link into an OBS *browser source*, and you set the size in OBS. The chat follows the size of the source, live: resize the source later, or use the same link in two sources of different sizes, each one draws its own size.

1. Open the module. Choose the look under **Look of the link** (or a **starting point**: Light column, Dark column, Dark strip, Quiet full screen; they only fill the options), then **Update the preview**.
2. Under **Link to copy into OBS**, **Show the address** and copy it into a new browser source. Set its width and height in OBS. The background is transparent.
3. For a second scene with another look (for example light with the newest at the top, then dark with the newest at the bottom): change the options, copy the new link into the other source. Same instance, same secret, nothing to go back to.

The preview is a tool to check only: its size (Column 400×900, Strip 1920×300, Full screen 1920×1080, or Free, which you can also drag by its corner) and its background never go into the link. The page has no script: « Update the preview » reloads it with the options in its address, the link and the preview are computed by the site, nothing is stored. **Edit the link by hand** reads a link: when its text differs from the generated one, the link wins and fills the options; otherwise the options win. The secret is shown there as `k=••••••••` and never sent back; do not paste a link with its real secret there (only the part after `?` is read), and copy the link with « Copy », not from that field.

### The arguments of the link

`/overlays/<instance>?k=<secret>` alone is the default look. Each argument that differs from the default is added; anything else is ignored.

| Argument | Values | Default |
|---|---|---|
| `f` font | `sys`, `round`, `serif`, `mono` | `sys` |
| `s` text size | `0.8`, `1`, `1.25`, `1.6` | `1` |
| `c` text colour | `auto` (from the background), `light`, `dark`, or 6 hexadecimal digits without `#` (`ffcc00`) | `auto` |
| `bg` message background | `none`, `soft`, `dark`, `light` | `soft` |
| `d` direction | `up` (newest at the bottom), `down` (newest at the top) | `up` |
| `n` messages shown | a whole number from 1 to 30 | `8` |
| `t` display time | `10`, `30`, `60`, `300` seconds, `0` (always) | `60` |
| `a` arrival animation | `rise`, `fade`, `pop`, `off` (none when the device asks for less motion) | `rise` |
| `b` badges and emotes | `all`, `emotes` (emotes only), `none` (text only) | `all` |
| `nc` coloured name | `1`, `0` | `1` |
| `sh` text shadow | `soft`, `strong`, `none` | `soft` |

- A value outside its list or its bounds, or longer than 6 characters, gives the default; the generator says so under the field and in one line above the options. An unknown argument is ignored and never written back. No argument can carry markup, an address or CSS.
- The generator warns when the text colour and the background are too close (contrast below 3:1 over a dark or a light scene), and when there is no background.
- A coloured name is made lighter or darker to stay readable on the chosen background.
- `k` is the only secret. The addresses of 1.0 (`size=…`, `w=…`, `h=…`) still work, with the default look: 1 minute, and, when they have no `n`, the number of messages of their old size (column 10, banner 3, full screen 12, free 8). The settings saved in 1.0 are not taken over: copy the new link.

### The page for phones

Off by default. Once shown, its address is under **Public page for phones**, with the same arguments as the OBS link (never the secret). Anyone with that address sees the live chat: the same messages as in OBS. Its colours, background and shadow follow the phone (light or dark), so that it stays readable, and are not written in its address; the other arguments apply (by default 8 messages, newest at the bottom). « Freeze » stops the scrolling on that phone only. Nothing can be typed, nothing is kept.

## What it does with the chat

- The page asks the site for new messages about every 1.5 seconds. Removals (one message, all the messages of a person, a cleared chat) leave the screen at the next request, in less than three seconds, with a 120 ms fade (none when the device asks for less motion).
- The text size follows the size of the source: no message is ever cut in half, there is never a scroll bar. When the space is full, the oldest messages leave first.
- Nothing is written to the database or to a journal. The Twitch bot keeps 5 minutes of chat in memory; this module keeps a short list in memory to apply removals.

## Safety

- The chat is shown as plain text only. A message cannot add markup, a script or a link.
- An emote is a picture whose address this module builds from the emote's number, on Twitch's picture server only. A name colour is used only when it is a real colour. Every length is bounded.
- The OBS address carries a secret. A wrong secret shows nothing. **Change the source address** makes a new one: the OBS sources with the old one stop.
- The page for phones never shows more than OBS does. It does not show the internal person identifiers of the bot.

## Known limits (December 2026)

- Twitch only, through the Twitch bot. Messages of the bot itself, commands (starting with `!`) and known bots are already left out by the bot.
- The address of emote pictures follows the template of Twitch's documentation (`static-cdn.jtvnw.net/emoticons/v2/<id>/static/dark/1.0`; format `static`, theme `dark`, scale `1.0`). If a picture does not load, the emote's name is written instead.
- With the Twitch bot 1.26.0 (no `chat.status`), the page cannot know whether the sharing is on: until a first message comes in, it only asks to update the bot.
- The versions of OBS whose browser does not know container units: the page then computes the text size itself.
- Touch targets in the administration (rule R27, 44 px): the controls this module draws itself (option pills, starting points, « Show the address », « Change the source address », « Update the preview », the `?` bubbles) are at least 44 px high (`min-h-11`). The « Copy » buttons are a brick of the core and stay 26 px high (35 px for other core links and buttons, gap T-042): the module cannot change them; the fix is planned in the core (an opt-in `touch` variant at 44 px). The OBS overlay and the public page are not concerned.
- The administration runs no script of a module: the preview is updated by reloading the page (« Update the preview »), not while you choose. Its scale is computed by the site for a wide screen and for a phone (below 1024 px wide); a « Free » preview dragged by its corner keeps the caption of the size typed.
