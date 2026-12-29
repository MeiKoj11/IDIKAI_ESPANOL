// Idikai for iPhone, run by the free app Scriptable.
// Lock Screen widget: shows a word. Home Screen widget: tap to add a word.
// The phone key is asked for once and kept in the iPhone's Keychain.
const SITE = "https://idikai-espanol.onrender.com";
const KEY = "idikai-phone-key";
const WORDS = "idikai-words";

async function call(route, body) {
  const req = new Request(`${SITE}/api/phone/${route}`);
  req.timeoutInterval = 60; // the site can be slow to wake up
  req.headers = { Authorization: `Bearer ${Keychain.get(KEY)}`, "Content-Type": "application/json" };
  if (body) {
    req.method = "POST";
    req.body = JSON.stringify(body);
  }
  const data = await req.loadJSON();
  if (req.response.statusCode === 401) Keychain.remove(KEY); // ask again next time
  if (req.response.statusCode !== 200) throw new Error(data.message || data.error);
  return data;
}

async function say(title, message) {
  const box = new Alert();
  box.title = title;
  if (message) box.message = message;
  box.addAction("OK");
  await box.presentAlert();
}

async function askForKey() {
  const box = new Alert();
  box.title = "Connect to Idikai";
  box.message = "Paste your phone key. It's in Idikai under Menu, Your account, Your phone.";
  box.addSecureTextField("Phone key");
  box.addAction("Connect");
  box.addCancelAction("Cancel");
  if ((await box.presentAlert()) === -1) return false;
  const key = box.textFieldValue(0).trim();
  if (!key) return false;
  Keychain.set(KEY, key);
  await call("themes"); // throws if the key is wrong
  return true;
}

async function addWord() {
  let spanish = "";
  let english = "";
  while (true) {
    const box = new Alert();
    box.title = "Add a word";
    box.addTextField("Spanish", spanish);
    box.addTextField("English", english);
    box.addAction("Save");
    box.addAction("Look up later");
    box.addCancelAction("Cancel");
    const choice = await box.presentAlert();
    if (choice === -1) return;
    spanish = box.textFieldValue(0).trim();
    english = box.textFieldValue(1).trim();
    if (!spanish) continue;
    try {
      const word = { spanish };
      if (choice === 0 && english) {
        const { themes } = await call("themes");
        const list = new Alert();
        list.title = "Save in";
        themes.forEach((name) => list.addAction(name));
        list.addCancelAction("Back");
        const picked = await list.presentSheet();
        if (picked === -1) continue;
        word.english = english;
        word.theme = themes[picked];
      }
      const { message } = await call("add", word);
      await say(message);
      return;
    } catch (e) {
      await say("Not saved", e.message);
      if (!Keychain.contains(KEY)) return;
    }
  }
}

// A different word every half hour. Offline, it uses the last list it got.
async function currentWord() {
  let words = [];
  try {
    words = (await call("words")).words;
    Keychain.set(WORDS, JSON.stringify(words));
  } catch (e) {
    if (Keychain.contains(KEY) && Keychain.contains(WORDS)) words = JSON.parse(Keychain.get(WORDS));
  }
  return words.length ? words[Math.floor(Date.now() / 1800000) % words.length] : null;
}

async function makeWidget() {
  const widget = new ListWidget();
  widget.refreshAfterDate = new Date(Date.now() + 1800000);
  const line = (text, font, color) => {
    const t = widget.addText(text);
    t.font = font;
    t.minimumScaleFactor = 0.6;
    if (color) t.textColor = new Color(color);
    return t;
  };
  if (config.runsInAccessoryWidget) {
    const word = Keychain.contains(KEY) ? await currentWord() : null;
    if (!word) line(Keychain.contains(KEY) ? "No words yet" : "Open Idikai in Scriptable", Font.body());
    else if (config.widgetFamily === "accessoryInline") line(`${word.spanish}: ${word.english}`, Font.body());
    else {
      line(word.spanish, Font.boldSystemFont(17)).lineLimit = 2;
      line(word.english, Font.systemFont(14)).lineLimit = 1;
    }
    return widget;
  }
  widget.backgroundColor = new Color("#561C24");
  line("Idikai", new Font("Georgia", 15), "#CCB093");
  widget.addSpacer();
  line("Add a word", new Font("Georgia", 26), "#E8D8C4");
  return widget;
}

if (config.runsInWidget || config.runsInAccessoryWidget) {
  Script.setWidget(await makeWidget());
} else {
  try {
    if (Keychain.contains(KEY) || (await askForKey())) await addWord();
  } catch (e) {
    await say("Couldn't connect", e.message);
  }
}
Script.complete();
