// The C# code the owner copies into Streamer.bot (sub-action "Execute C# Code", in an action run by a timer every few seconds).
// What it does, and nothing else: pair once with the code, ask the site for the actions to run, run each one BY ITS NAME (CPH.RunAction), say what happened.
// It never runs code received from the site: the site only sends names from the allow list and three short words (user, reward, message).
// Verified against docs.streamer.bot (2026-12-03): CPH.RunAction(name, runImmediately), CPH.SetArgument, CPH.GetGlobalVar / SetGlobalVar (persisted flag),
// Newtonsoft used in the docs. NOT verified: that WebClient needs no extra reference, that an argument set before RunAction reaches the action run inline.

/** C# string literal content: only what the site itself writes (an https address, an 8-letter code); escaped anyway. */
const lit = (s) => String(s ?? "").replace(/[\\"]/g, (c) => `\\${c}`).replace(/[\r\n]/g, "");

/** The code to copy, with the address of this instance and the current pairing code. About 45 lines, and still valid C# if the newlines are lost (no `//` comment). */
export function csharp({ base, code }) {
  return `using System;
using System.Net;
using System.Text;
using Newtonsoft.Json.Linq;

/* Curiosa: runs, by their name, the Streamer.bot actions your site allows. Nothing else. */
public class CPHInline
{
    const string Site = "${lit(base)}";
    const string Code = "${lit(code)}";

    public bool Execute()
    {
        string token = CPH.GetGlobalVar<string>("curiosaToken", true);
        try
        {
            if (string.IsNullOrEmpty(token) || CPH.GetGlobalVar<string>("curiosaCode", true) != Code)
            {
                token = (string)JObject.Parse(Call("/pair", null, new JObject { ["code"] = Code }.ToString()))["token"];
                CPH.SetGlobalVar("curiosaToken", token, true);
                CPH.SetGlobalVar("curiosaCode", Code, true);
            }
            string cursor = CPH.GetGlobalVar<string>("curiosaCursor", false) ?? "0";
            JObject answer = JObject.Parse(Call("/pull?cursor=" + Uri.EscapeDataString(cursor), token, null));
            CPH.SetGlobalVar("curiosaCursor", (string)answer["cursor"], false);
            foreach (JObject order in (JArray)answer["actions"])
            {
                foreach (var arg in (JObject)order["args"]) CPH.SetArgument("curiosa_" + arg.Key, (string)arg.Value);
                bool ran = CPH.RunAction((string)order["name"], true);
                var ack = new JObject { ["id"] = order["id"], ["status"] = ran ? "done" : "ignored", ["code"] = ran ? "ok" : "unmapped" };
                Call("/ack", token, ack.ToString());
            }
        }
        catch (WebException e)
        {
            var r = e.Response as HttpWebResponse;
            if (r != null && r.StatusCode == HttpStatusCode.Unauthorized) CPH.SetGlobalVar("curiosaToken", "", true);
            CPH.LogWarn("Curiosa: " + e.Message);
        }
        return true;
    }

    string Call(string path, string token, string body)
    {
        using (var web = new WebClient())
        {
            web.Encoding = Encoding.UTF8;
            web.Headers[HttpRequestHeader.ContentType] = "application/json";
            if (!string.IsNullOrEmpty(token)) web.Headers[HttpRequestHeader.Authorization] = "Bearer " + token;
            return body == null ? web.DownloadString(Site + path) : web.UploadString(Site + path, body);
        }
    }
}
`;
}

/** The address the code talks to: `<site>/m/<instance key>`. */
export const baseOf = (ctx) => `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/m/${ctx.instance.key}`;

/**
 * The C# code that sends the scene or the game (one code for both triggers): it reads `obs.sceneName` (trigger "OBS Scene Changed") or `gameName`
 * (trigger "Stream Update"), both named in docs.streamer.bot (2026-12-03), and POSTs them as JSON to the secret address: any character goes through,
 * "Jeu & Chat" included, unlike a variable written into a Fetch URL address (whose replacement and encoding the docs do not describe).
 */
export function signalCsharp({ address }) {
  return `using System.Net;
using System.Text;
using Newtonsoft.Json.Linq;

/* Curiosa: sends the scene or the game to your site. */
public class CPHInline
{
    const string Address = "${lit(address)}";

    public bool Execute()
    {
        var body = new JObject();
        if (CPH.TryGetArg("obs.sceneName", out string scene)) { body["kind"] = "scene"; body["value"] = scene; }
        else if (CPH.TryGetArg("gameName", out string game)) { body["kind"] = "game"; body["value"] = game; }
        else return true;
        try
        {
            using (var web = new WebClient())
            {
                web.Encoding = Encoding.UTF8;
                web.Headers[HttpRequestHeader.ContentType] = "application/json";
                web.UploadString(Address, body.ToString());
            }
        }
        catch (WebException e) { CPH.LogWarn("Curiosa: " + e.Message); }
        return true;
    }
}
`;
}
