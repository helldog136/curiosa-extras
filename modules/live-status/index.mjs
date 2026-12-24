// Statut du live — module de Curiosa. Il PRÉSENTE l'état « en direct » (bannière, lecteur intégré, section d'accueil) ; il ne parle jamais à Twitch ni à YouTube.
// Twitch : le service FACULTATIF `twitch.live` de Ma Chaîne Twitch, qui le demande au Connecteur Twitch (seul à connaître l'application et les jetons) ; voir source.mjs.
// YouTube : le service FACULTATIF `youtube.live` (méthode `current`) de Chaîne YouTube, interrogé avec parcimonie (2 unités de limite par vérification) ; voir youtube.mjs.
// Un site Twitch seul se comporte exactement comme avant : sans Chaîne YouTube, aucun appel de plus, aucune ligne de plus.
// Les fichiers voisins sont importés avec la même « version » que celui-ci (jamais d'ancien fichier resté en mémoire après une mise à jour).
const q = new URL(import.meta.url).search;
const { liveSources, setupGap, CHANNEL_RE } = await import(new URL(`./source.mjs${q}`, import.meta.url).href);
const { adoptLegacy } = await import(new URL(`./adopt.mjs${q}`, import.meta.url).href);
const { bannerHtml, playersHtml, youtubeClickHtml } = await import(new URL(`./view.mjs${q}`, import.meta.url).href);
const { youtubeLives, watchUrl, embedUrl } = await import(new URL(`./youtube.mjs${q}`, import.meta.url).href);
const { nextStream, whenLabel, SERVICE: NEXT_SERVICE } = await import(new URL(`./next.mjs${q}`, import.meta.url).href);

const playerSrc = (ctx, channel) => `https://player.twitch.tv/?channel=${channel}&parent=${new URL(ctx.api.siteUrl).hostname}&muted=true`;

// Le lecteur Twitch d'avant, inchangé (voir ci-dessous pour ses règles).
async function twitchPlayer(ctx) {
    const always = ctx.setting("playerWhen") === "always";
    const known = await liveSources(ctx, { status: false });
    // « Toujours » avec une seule chaîne : aucun appel d'état nécessaire.
    const all = always && known.length <= 1 ? known : await liveSources(ctx);
    const live = all.filter((s) => s.live && CHANNEL_RE.test(s.channel));
    const shown = live.length ? live : always && all.length ? [all[0]] : [];
    if (!shown.length) return null;
    const title = (s) => `Twitch — ${s.channel}`;
    if (shown.length === 1) return [{ type: "embed", title: title(shown[0]), src: playerSrc(ctx, shown[0].channel) }];
    return [{ type: "html", html: playersHtml(shown.map((s) => ({ name: s.name, channel: s.channel, src: playerSrc(ctx, s.channel), title: title(s) })), ctx.instance.key, ctx.t("playerChoice")) }];
}

// Nobody is live: the next stream of the Stream schedule, if there is one (service `planning.next`, optional). Nothing without the module, without a stream to come, or when turned off.
async function nextBanner(ctx) {
    if (ctx.setting("announceNext") === false) return null;
    const n = await nextStream(ctx);
    if (!n) return null;
    return [{ type: "banner", tone: "info", href: "/planning", text: ctx.t(n.game ? "nextGame" : "next", { when: whenLabel(n, ctx.locale), game: n.game }) }];
}

export default ({
    slots: {
        // Une chaîne Twitch en direct et rien d'autre : la bannière d'avant, à l'identique. Plusieurs : une ligne par chaîne (nom, titre, jeu, spectateurs, « Regarder »).
        // YouTube en direct (seul ou avec Twitch) : « En direct sur YouTube » avec son lien, ou une ligne par plateforme quand il y en a plusieurs.
        async "layout.banner"(ctx) {
            const [all, yt] = await Promise.all([liveSources(ctx), youtubeLives(ctx)]);
            const live = all.filter((s) => s.live && CHANNEL_RE.test(s.channel));
            const n = (s) => Number.isFinite(s.status?.viewers) ? s.status.viewers : null;
            const labels = () => ({ live: ctx.t("liveMany"), watch: ctx.t("watch"), viewers: (c) => ctx.t(c === 1 ? "viewersOne" : "viewersMany", { count: c }) });
            if (!yt.lives.length) {
                if (!live.length) return nextBanner(ctx);
                if (live.length === 1) return [{ type: "banner", tone: "success", text: ctx.t("live", { channel: live[0].channel }), href: `https://twitch.tv/${live[0].channel}` }];
                return [{ type: "html", html: bannerHtml(live.map((s) => ({ name: s.name, channel: s.channel, title: s.status?.title, game: s.status?.game, viewers: n(s) })), labels()) }];
            }
            if (!live.length && yt.lives.length === 1) return [{ type: "banner", tone: "success", text: ctx.t("liveYoutube"), href: watchUrl(yt.lives[0].videoId) }];
            const rows = [
                ...live.map((s) => ({ platform: "Twitch", name: s.name, channel: s.channel, title: s.status?.title, game: s.status?.game, viewers: n(s) })),
                ...yt.lives.map((l) => ({ platform: "YouTube", name: l.name, title: l.title, href: watchUrl(l.videoId) })),
            ];
            return [{ type: "html", html: bannerHtml(rows, labels()) }];
        },
    },
    sections: {
        // Le lecteur de Twitch affiche, hors ligne, un gros panneau « {chaîne} est hors ligne » : sur l'accueil, il tombe juste sous le prochain
        // stream et fait doublon. Quand Twitch peut dire si une chaîne est en direct, le lecteur n'apparaît donc qu'en direct ; le réglage
        // « Quand l'afficher » = « toujours » rétablit l'ancien comportement (lecteur de la première chaîne s'il n'y a aucun direct). Quand on ne peut PAS le savoir
        // (pas d'identifiants Twitch, Chaîne Twitch absente) ou que Twitch ne répond pas, il n'est pas affiché : mieux vaut pas de lecteur que le panneau blanc « hors ligne ».
        // Plusieurs chaînes en direct : le lecteur de la première (ordre de création), et une pastille par chaîne pour changer.
        async player(ctx) {
            const yt = await youtubeLives(ctx);
            // Pas de YouTube en direct : exactement le lecteur d'avant.
            if (!yt.lives.length) return twitchPlayer(ctx);
            // YouTube en direct : si Twitch ne l'est pas, c'est le lecteur YouTube ; si les deux le sont, un seul lecteur, celui que la propriétaire a choisi (Twitch par défaut) ; l'autre reste un lien dans la bannière.
            const onTwitch = (await liveSources(ctx)).some((s) => s.live && CHANNEL_RE.test(s.channel));
            if (onTwitch && ctx.setting("playerPlatform") !== "youtube") return twitchPlayer(ctx);
            const v = yt.lives[0];
            const title = `YouTube — ${v.name}`;
            if (ctx.setting("youtubeLoad") === "auto") return [{ type: "embed", title, src: embedUrl(v.videoId) }];
            return [{ type: "html", html: youtubeClickHtml({ src: embedUrl(v.videoId, { autoplay: true }), title }, ctx.instance.key, { start: ctx.t("ytStart"), note: ctx.t("ytNote") }) }];
        },
    },
    async adminPanel(ctx) {
        // The hand-over of the old Twitch settings runs at the data update; if the Twitch channel did not answer then, it is tried again here, when the page is opened
        // (it never throws, and with nothing left to hand over it only reads three empty values). No hourly task any more.
        await adoptLegacy(ctx);
        const t = ctx.t, edit = { href: "?tab=settings" };
        // Une carte par source (R33) : Twitch (application du site + chaîne) et YouTube (clé + chaîne). Une source absente (module non installé) n'a pas de carte ;
        // sans aucune source, une seule carte « à configurer » propose de les installer. Sans application Twitch ou sans chaîne, le lecteur ne peut jamais s'afficher
        // (sauf réglage « toujours »), avec le lien vers l'endroit où cela se règle.
        const twitchGap = await setupGap(ctx);   // null : Ma Chaîne Twitch n'est pas installée
        const always = ctx.setting("playerWhen") === "always";
        // YouTube : la réponse est celle que les visiteurs voient (gardée quelques minutes) ; ouvrir cette page ne coûte donc presque rien.
        const yt = await youtubeLives(ctx);
        // Une source « absente » = aucun fournisseur du tout (un fournisseur présent mais muet ou en panne n'est pas absent).
        const hasProvider = async (service) => { try { const l = await ctx.api.services.providers(service); return Array.isArray(l) && l.length > 0; } catch { return false; } };
        const blocks = [];
        if (twitchGap === null && yt.state === "none" && !(await hasProvider("twitch.live")) && !(await hasProvider("youtube.live"))) {
            return [{ type: "connection", id: "sources", title: t("sourcesTitle"), state: "notConfigured", reason: t("needSource"),
                setup: [{ type: "suggestInstall", service: "twitch.live", reason: t("suggestTwitch") }, { type: "suggestInstall", service: "youtube.live", reason: t("suggestYoutube") }] }];
        }
        if (twitchGap !== null) {
            const gap = always ? false : twitchGap;
            if (gap === "app") blocks.push({ type: "connection", id: "twitch", title: t("twitchTitle"), state: "notConfigured", reason: t("twitchApp"), primary: { label: t("openConnector"), href: "/admin/modules/twitch-connector" } });
            else if (gap === "channel") blocks.push({ type: "connection", id: "twitch", title: t("twitchTitle"), state: "notConfigured", reason: t("twitchChannel"), primary: { label: t("openTwitch"), href: "/admin/modules/twitch-channel" } });
            else {
                // The state is the source's real one: a channel that Twitch cannot answer for (answers are kept a few minutes, like the visitors' ones) makes the card degraded.
                const sources = await liveSources(ctx);
                const channels = sources.map((x) => x.channel);
                const broken = sources.find((x) => x.status && x.status.known !== true && x.status.error);
                if (broken) {
                    const refused = ["auth", "config", "forbidden", "scope"].includes(broken.status.error);
                    blocks.push({ type: "connection", id: "twitch", title: t("twitchTitle"), state: "degraded", reason: t(refused ? "twitchRefused" : "twitchDown"), primary: { label: t("openConnector"), href: "/admin/modules/twitch-connector" }, edit });
                } else blocks.push({ type: "connection", id: "twitch", title: t("twitchTitle"), state: "configured", summary: channels.length ? t("sumTwitch", { list: channels.join(", ") }) : t("sumAlways"), edit });
            }
        }
        if (yt.state === "unknown") {
            const g = yt.gap;
            const [state, text, label, link] = g === "channel" ? ["notConfigured", "ytNeedChannel", "openYoutube", "youtube-channel"]
                : ["config", "auth", "unavailable"].includes(g) ? ["notConfigured", "ytNeedKey", "openYoutubeConnector", "youtube-connector"]
                : ["degraded", ["quota", "rate"].includes(g) ? "ytQuota" : "ytDown", "openYoutubeConnector", "youtube-connector"];
            blocks.push({ type: "connection", id: "youtube", title: t("youtubeTitle"), state, reason: t(text), primary: { label: t(label), href: `/admin/modules/${link}` }, ...(state === "degraded" ? { edit } : {}) });
        } else if (yt.state !== "none") blocks.push({ type: "connection", id: "youtube", title: t("youtubeTitle"), state: "configured", summary: t("sumYoutube"), edit });
        // The next stream needs the Stream schedule module: said only while it is missing and the announcement is on (nothing when all is well).
        if (ctx.setting("announceNext") !== false && !(await hasProvider(NEXT_SERVICE))) {
            blocks.push({ type: "connection", id: "next", title: t("nextTitle"), state: "notConfigured", reason: t("nextNeed"), setup: [{ type: "suggestInstall", service: NEXT_SERVICE, reason: t("suggestNext") }] });
        }
        return blocks;
    },
    // Reprise automatique des anciens identifiants Twitch (voir adopt.mjs) : à la mise à jour des données, puis réessayée à l'ouverture de cette page tant qu'il en reste
    // (Chaîne Twitch momentanément indisponible). Plus de tâche horaire (1.4.4). Étape 2 de la suppression : une prochaine version retire cette reprise (docs/MIGRATIONS.md).
    migrations: { 2: async (ctx) => { await adoptLegacy(ctx); } },
});
