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

You need **Node.js** (version 22 or newer) and **Git**.

1. **Install Node.js:** download the **LTS** version from https://nodejs.org and run the installer. To check it worked, open a terminal and run:
   ```
   node --version
   ```
   It should print `v22` or higher. Terminals: on Windows use **PowerShell** or **Terminal**; on a Mac use **Terminal**.
2. **Install Git** if you don't have it: https://git-scm.com/downloads. Macs usually have it already.
3. **Get the code.** The repository is private, so Asher has to add you as a collaborator on GitHub first. Accept the email invite, then run:
   ```
   git clone https://github.com/Asher-Coleman-GIT/ochem-final-trainer.git
   cd ochem-final-trainer
   ```
   If Git asks you to sign in, use your GitHub account.
   *No Git?* On the repo's GitHub page, click **Code → Download ZIP**, unzip it, and open a terminal in that folder.
4. **Install the app's packages.** This takes a minute or two the first time:
   ```
   npm install
   ```

## Run it

From the `ochem-final-trainer` folder:

```
npm run dev
```

Then open **http://localhost:5173** in your browser. Chrome, Edge, Firefox and Safari all work. Leave the terminal open while you study, and press **Ctrl + C** in it to stop the app.

Next time, `cd` into the folder and run `npm run dev` again; you don't need to repeat the install.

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

- **Your progress is saved in your browser** on that computer. It isn't shared with anyone, and clearing your browser data erases it. Using a different browser or computer starts fresh.
- **Accuracy:** every problem was checked carefully, and the ones made up for extra practice were solved a second time by a separate checker. Mistakes are still possible, so if something looks off, check Klein or ask your TA, and tell Asher which problem it was. The small grey label at the top of each problem says where it came from: a quiz page, or "generated".
- **Phones:** it works in a phone browser, but it's designed for a laptop. On a phone, open your computer's address on the same Wi-Fi network: run `npm run dev -- --host` and use the "Network" address it prints.

## Troubleshooting

- **`npm` or `node` is "not recognized" / "command not found":** close and reopen the terminal after installing Node.js. On Windows, restart if it still isn't found.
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
