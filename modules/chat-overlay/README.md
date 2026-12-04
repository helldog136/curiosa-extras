# On-screen chat

Shows the chat of your Twitch channel in OBS, at any size, and, if you turn it on, on a page for phones. Messages removed by moderation disappear in less than three seconds.

## What you need

The **Twitch bot** module (works with 1.26.0; 1.26.1 or later for the page to tell the state of the sharing), with « Make the chat available to other modules » ticked in its settings. That setting is off by default. Without it the chat stays empty, and the page of this module says why, in one line with one link:

- Bot not installed: « Not configured », with « Add the Twitch bot » (the module's page in the catalogue).
- Bot installed, sharing off: « Not configured », with « Open the Twitch bot ».
- Sharing on but a problem on the way (permission missing, Twitch not answering…): « Degraded », with the reason and the link to the bot.
- Everything in place: « Configured », the pill, « Messages received from … » and a link « Open the Twitch bot ».
- A Twitch bot module that is installed but has no page yet counts as not installed: the link then opens its page in the catalogue, where it can be set up.

The state is the one the bot gives in `chat.status`. If the list of installed modules cannot be read, the page does not claim the bot is missing: it shows what the bot says.

## How to use it

1. Open the module. Under **OBS source size**, choose a ready size: **Side column** 400 × 1080, **Bottom banner** 1920 × 300, **Full screen** 1920 × 1080, or **Custom size**.
2. Under **In OBS**, show the address and copy it into a new *browser source*. Copy the width and the height shown just below into the same source. The background is transparent.
3. The preview shows the chat at that size, with sample messages.
4. The look is in the **Settings** tab: font, text size, text colour, message background, direction, messages shown, display time. **Advanced settings**: arrival animation, badges and emotes, coloured name, text shadow.

One instance is one scene: for a second scene with another look, add a second instance. Each one has its own secret address.

### The page for phones

Off by default. Once shown, its address is under **Public page for phones**. Anyone with that address sees the live chat: the same messages as in OBS, light or dark depending on the phone, newest at the bottom. « Freeze » stops the scrolling on that phone only. Nothing can be typed, nothing is kept.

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
- Touch targets in the administration (rule R27, 44 px): measured on the real page, the size pills, « Show the address » and « Change the address of the source » are 35 px high, and the « Copy » buttons 26 px, even at 390 px; the other controls reach 44 px at 390 px. They are bricks of the core (links, copy button, `ui.btn`, which only guarantees 44 px under 640 px for buttons), so the module cannot fix them. Accepted for 1.0.0; the fix is planned in the core (an opt-in `touch` variant at 44 px, nothing existing changes). The OBS overlay and the public page are not concerned.
