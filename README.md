# OChem Final Trainer

A practice app for the **CHEM 2311** (Organic Chemistry I, University of Utah) final exam. It follows the course textbook, Klein's *Organic Chemistry*, 5th edition. The problems are modeled on the course quizzes, and the centerpiece is **arrow-pushing**: you draw curved arrows on real structures, one mechanism step at a time.

It runs entirely in your web browser on your own computer. You don't need an account or an internet connection once it's installed, and your progress stays in your browser.

## What's inside

- **285 problems** covering Midterms 1–3 and the final's reaction list:
  - **Midterm 1:** acid–base, pKa and equilibria, resonance, MO theory.
  - **Midterm 2:** chairs, Newman projections, stereochemistry, NMR and MS.
  - **Midterm 3:** SN1/SN2/E1/E2, carbocation rearrangements.
  - **Final reactions:** alkenes, alkynes, alcohols, epoxides, carbonyls.
- **64 arrow-pushing mechanisms**, graded step by step.
- Many question types: pick the product or the faster reaction, choose reagents, tap the most acidic H, rank, classify, solve equilibria and log K, build chairs, pick Newman projections, solve structures from spectra, and short "explain why" answers.

## Install

You need **Node.js** (version 22 or newer) and **Git**. The repository is private, so first ask Asher to add you as a collaborator on GitHub, then accept the email invite.

Pick the steps for your computer: **[Windows](#windows)** or **[Mac / Linux](#mac--linux)**.

### Windows

1. **Install Node.js.**
   - Go to https://nodejs.org, download the **LTS** "Windows Installer (.msi)", and run it.
   - Keep the default options and click Next through to Finish. Leave "Automatically install the necessary tools" **unchecked**; this app doesn't need them.
2. **Install Git.**
   - Download **Git for Windows** from https://git-scm.com/download/win and run it.
   - The default options are fine. It also installs the Git Credential Manager, which handles signing in to GitHub.
3. **Open PowerShell.** Press the **Start** key, type `PowerShell`, and open **Windows PowerShell**, or **Terminal** on Windows 11. If it was already open, close it and open a new one so it finds the new programs.
4. **Check both installed:**
   ```
   node --version
   git --version
   ```
   `node` should print `v22` or higher. If either says "not recognized", restart your computer and try again.
5. **Download the app.** These commands put it in your **Documents** folder:
   ```
   cd $HOME\Documents
   git clone https://github.com/Asher-Coleman-GIT/ochem-final-trainer.git
   cd ochem-final-trainer
   ```
   The first time, a GitHub sign-in window pops up. Sign in with the GitHub account Asher invited.
6. **Install the app's packages.** This takes a minute or two:
   ```
   npm install
   ```
   > **If you see** *"npm.ps1 cannot be loaded because running scripts is disabled on this system"*: that's a Windows PowerShell safety setting. Run this once, type `Y` if asked, then run `npm install` again:
   > ```
   > Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   > ```
   > If you'd rather not change it, use **Command Prompt** (search Start for `cmd`) instead of PowerShell for all the commands here. They work the same, except use `cd %USERPROFILE%\Documents` in step 5.

*No Git?* On the repo's GitHub page, click **Code → Download ZIP**. Right-click the ZIP, choose **Extract All…**, and open the extracted folder (the one with `package.json` in it). Click the folder's address bar, type `powershell`, and press Enter to open PowerShell in that folder. Then do step 6.

### Mac / Linux

1. **Install Node.js:**
   - **Mac:** download the **LTS** macOS installer from https://nodejs.org and run it.
   - **Linux:** use https://nodejs.org/en/download, or your distro's packages if they offer version 22+.
2. **Git:** Macs usually have it. If `git --version` offers to install the Command Line Developer Tools, accept. On Linux, install `git` from your package manager.
3. Open **Terminal** and run:
   ```
   node --version          # should print v22 or higher
   cd ~/Documents
   git clone https://github.com/Asher-Coleman-GIT/ochem-final-trainer.git
   cd ochem-final-trainer
   npm install
   ```
   If Git asks for a password, GitHub needs a **personal access token**, not your account password. The easiest fix is the GitHub CLI: install it from https://cli.github.com, run `gh auth login`, and clone again. Or use the Download ZIP route described under Windows.

## Run it

From the `ochem-final-trainer` folder:

```
npm run dev
```

Then open **http://localhost:5173** in your browser. Chrome, Edge, Firefox and Safari all work. Leave the terminal window open while you study; to stop the app, click in it and press **Ctrl + C**.

On Windows, the firewall may ask whether to allow Node.js on networks. You can click **Cancel**; the app works on your own computer either way.

**Next time**, open PowerShell (or Terminal), go to the folder, and start it; you don't need to repeat the install:

```
cd $HOME\Documents\ochem-final-trainer      # Windows PowerShell
cd ~/Documents/ochem-final-trainer          # Mac / Linux
npm run dev
```

**To get Asher's latest problems and fixes**, run this from the same folder (ZIP users: download a fresh ZIP):

```
git pull
npm install
```

## How to use it

The sidebar has three modes:

### Practice
Work through problems one at a time and get feedback right away.
- Filter by **exam** and **question type** in the sidebar, or click a **topic tile** to stick to one topic. Each tile shows how many problems in that topic you've tried and your accuracy, coloured red, yellow or green.
- After you answer, you'll see the correct answer and an explanation. Only your **first** try counts toward your stats; use **Try again** as much as you like.

### Arrow-pushing (mechanism problems)
1. Click a **lone pair** (an atom with dots) or a **bond** where the electrons start.
2. Click where they go: an **atom** (to make a new bond, or for a leaving group to take the electrons) or a **bond** (to make a π bond).
3. Add all of the step's arrows, then click **Check step**. If you're right, the next intermediate appears.
- Click an arrow to delete it. **Undo** removes the last one.
- If an arrow should start from the other atom of the bond you picked, click **Other end of bond**.
- **Show next arrow** gives you one correct arrow but costs part of that step's credit. **Reveal step** shows the whole step and scores it 0, so it asks you to confirm first.
- Proton transfers use a generic base **B:** and acid **H–A**, so you don't need to pick a specific acid or base.

### Exam
A practice quiz built like the real ones: 5–8 multi-part questions, 100–150 points, about a third of the points from mechanisms. Pick a timer (untimed, 50, 75 or 120 min, or custom). You get **no feedback until you submit**; then you see your score, each answer, and the key.

### Review
Problems you missed come back on a spaced schedule: after 10 minutes, then 1, 3, 7 and 21 days as you get them right. Click **Start review** to work through what's due. The topic tiles show where you're weakest; click one to retry that topic's misses.

### Keyboard shortcuts (laptop)
Press **?** in Practice to see the list.

| Key | Does |
|---|---|
| ← → | Previous / next problem |
| R | Random problem |
| Enter | Check step / submit |
| H | Show next arrow (costs credit) |
| U or Ctrl/⌘ + Z | Undo last arrow |
| Esc | Cancel an arrow you started |
| 1–5 or A–E | Pick a multiple-choice option |

Shortcuts are switched off during Exam mode.

## Good to know

- **Your progress is saved in your browser** on that computer. It isn't shared with anyone, and clearing your browser data erases it. Using a different browser or computer starts fresh, unless you move it: **Export progress** (bottom of the left sidebar; at the bottom of the page on a phone) saves a small `.json` file, and **Import progress** on the other device reads it back. Importing asks whether to *Replace* that browser's progress or *Merge* the two (it keeps every attempt and, for each problem, the review schedule from whichever side practised it last). A file that isn't a valid export is refused and nothing changes.
- **Dark mode:** the sidebar (the moon/sun button at the top on a phone) switches between System, Light and Dark; System follows your device. Structures and arrows stay on a light panel in dark mode so they look exactly as drawn.
- **Accuracy:** every problem was checked carefully, and the ones made up for extra practice were solved a second time by a separate checker. Mistakes are still possible, so if something looks off, check Klein or ask your TA, and tell Asher which problem it was. The small grey label at the top of each problem says where it came from: a quiz page, or "generated".
- **Phones:** it works in a phone browser, but it's designed for a laptop. On a phone, open your computer's address on the same Wi-Fi network: run `npm run dev -- --host` and use the "Network" address it prints.

## Troubleshooting

- **`npm` or `node` is "not recognized" / "command not found":** close and reopen the terminal after installing Node.js. On Windows, restart if it still isn't found.
- **Windows: "running scripts is disabled on this system":** see the note in Windows step 6, or use Command Prompt instead of PowerShell.
- **Windows: `npm install` fails with "EPERM" or "operation not permitted":** the folder is probably syncing to OneDrive, or an antivirus scan is locking files. Pause OneDrive syncing, or clone the app into a folder outside OneDrive such as `C:\ochem-final-trainer` (`cd C:\` then `git clone …`), and run `npm install` again.
- **`npm install` fails:** check `node --version` says 22 or higher, then try again.
- **The page is blank or molecules don't draw:** wait a few seconds on first load while the chemistry drawing engine starts up, then refresh. If it's still blank, make sure the terminal running `npm run dev` hasn't stopped.
- **Port 5173 is already in use:** Vite will pick another port and print it, so open the address it shows.

## For the curious (developer commands)

```
npm test           # automated tests for the grading logic
npm run validate   # checks every problem in content/ (structures parse, arrows reproduce each step, answer keys are consistent)
npm run build      # production build into dist/
```

Problems live as JSON in `content/`, and the app code is in `src/`. `CLAUDE.md` has the full design spec.
