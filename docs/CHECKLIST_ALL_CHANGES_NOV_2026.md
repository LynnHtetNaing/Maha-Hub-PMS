# Check list: everything changed in this work (Nov 2026)

How to use: do a hard refresh first (Ctrl+F5). Tick each line. "Expect" is what should happen. Check Light and Dark where it says (L/D).
Send me the line number and a screenshot for anything that is wrong.
This list is updated in every PR: new work is added, and a line that a later change refines or replaces is rewritten.

## A. Sign-in, Warning and Select pages (before a system opens)
1. [ ] Open pms.maha-hub.com in a new tab. Expect: the sign-in is in **Light**, even if you used Dark before.
2. [ ] Top-right button shows a moon and "Dark". Click it. Expect: page turns Dark, button shows a sun and "Light". Open a new tab: Light again. (L/D)
3. [ ] The Light/Dark button on these pages never changes the mode inside the system.
4. [ ] Provider Console sign-in has **no** Light/Dark button.
5. [ ] Username box has a person icon, password box a key icon.
6. [ ] The eye on the password box is **crossed out** while hidden and **open** while shown.
7. [ ] "Remember me" ticked + sign in. Expect: the browser asks "Save password?". Choose Save. Next time the username and password fill in.
8. [ ] Warning page (Expiring Soon) sits higher on the page, not low. Its close button is small and round.
9. [ ] Warning page, Select System (Frontend/Backend) and Select Property pages have Dark/Light and Sign out buttons with icons.
10. [ ] Sign in, stay on the Warning page, press F5. Expect: you **stay** on the Warning page. Same on Frontend/Backend page.
11. [ ] Loading screen after a refresh says the system you are in: "Maha PMS" or "Maha Booking".

## B. Browser tab icon and address
12. [ ] While a page loads, the tab shows a circle of rolling dots, then the Maha logo comes back as the page lands.
13. [ ] A tab in the background shows the Maha logo, never a frozen circle.
14. [ ] Type pms.maha-hub.com in the address bar. The suggestion shows the Maha **logo** (Shift+Delete the old suggestion once, visit twice).
15. [ ] pms.maha-hub.com/crm/ shows the animated Maha 404 page (not the CRM). Also /reach/ and /connect/.
16. [ ] crm.maha-hub.com opens the CRM normally.

## C. Messages and close buttons
17. [ ] Save something: a green-tick note in the middle/bottom. An error: a red-triangle note. Information: a blue "i" note. Same words as before. (L/D)
18. [ ] Open any pop-up: the close button is a small round button (30px) with a thin cross, not big.
19. [ ] Same small close button on: booking confirmation, Authenticator card, Warning page, CRM pop-ups, Booking guest amenity pop-up.

## D. Departures
20. [ ] Departures has a **Status** box before Sort by: Due Out (default), Checked Out, All.
21. [ ] Due Out shows only guests in house and due out. Checked Out shows guests already out. All shows both.
22. [ ] A guest in house with a departure date before today shows a red **Overdue** badge.
23. [ ] Arrivals shows only guests not yet checked in (no Status box).

## E. Systems, Booking Engine, switching
24. [ ] Sign in through the Booking Engine sign-in. Expect: sidebar says **Maha Booking** and the menu lists: Amenities, Policies & Notices, Photos, Booking Engine Bookings, Channel Rates, Promotions & Discount Codes, Central Allotment, Reports, Email Alerts, Booking Theme, Booking Button Code.
25. [ ] No Back button on any of those pages. No Frontend/Backend switch.
26. [ ] Refresh. Expect: you stay in the Booking Engine.
27. [ ] Switch-system icon: icons beside names, **no notes**, a map **pin** on the system you are in (Booking when in Booking, PMS when in PMS).
28. [ ] Switch to PMS. Expect: loading screen "Switching to Maha PMS", then PMS opens fresh. Refresh: you stay in PMS. Switch back to Booking the same way.

## F. Shifts: sign-in
29. [ ] Under the password there is one **Shift** line (drop-down). Nothing is chosen; it says "Select your shift".
30. [ ] Choices read: Morning Shift (M) - 06:00 - 14:00, Afternoon Shift (A) - 14:00 - 22:00, Night Shift (N) - 22:00 - 06:00. The one that fits the time shows "now".
31. [ ] Sign in without choosing a shift. Expect: "Choose your shift." and you stay on the page.
32. [ ] No Opening cash box on the sign-in any more. No row of shift boxes.
33. [ ] Everybody chooses a shift (no more "no shift" users) at the Maha PMS sign-in. Booking Engine sign-in has no shift line.
34. [ ] Choose a shift outside its period (e.g. Afternoon at 11:00). Expect, after the password: "You chose the Afternoon shift (14:00 - 22:00), but it is 11:25 now. Is this the shift you want to open?" Cancel returns to sign-in; Confirm goes on.
35. [ ] The night person after Close Day signs in as **Morning** before 06:00: **no** question.
36. [ ] Morning at 15:00 asks the question. Afternoon at 04:30 asks the question.

## G. Opening Shift Cash pop-up
37. [ ] Right after sign-in (before any page): pop-up "Opening Shift Cash", Skip and Save. (L/D)
38. [ ] Save 5,000: goes on. Skip: goes on with nothing.
39. [ ] Typing letters gives "Type a number, or press Skip."
40. [ ] Order is: Opening cash pop-up, then Subscription warning (if any), then Frontend/Backend (if you have it), then the system.
41. [ ] Press F5 before answering: you come back to the pop-up. Someone continuing their own open shift is not asked again.

## H. Shared shift, closing, logout
42. [ ] Two people sign in to the same shift. Shift page shows "Whole Afternoon shift · 2 people".
43. [ ] Sign out (no question asked). Sign in to another shift: works, no need to close.
44. [ ] One person presses **Close shift**: a warning says how many people will be signed out. After Confirm the shift closes for everybody and both are signed out within seconds.
45. [ ] Close shift with no count typed: allowed ("not counted"). With a count typed: variance is shown as before.
46. [ ] A new person signs in to a shift somebody closed: it opens again; the shift page shows "Last count before this shift was opened again".
47. [ ] Same person reopens their own closed shift (same business date): same record, old count kept in the trail.
48. [ ] After Close Day nothing of the old date is opened; a new shift opens for the new date.
49. [ ] Opening cash is tied to each person's own shift; the shift float panel and the float row still work.

## I. Close Day, Morning first and Night rule
50. [ ] Close Day does **not** wait for other shifts. Shifts left open are closed as "Not counted" (never as a difference of 0.00).
51. [ ] After Close Day everybody is signed out ("Signing you out in 6 seconds").
52. [ ] Right after Close Day, the sign-in **Shift** list has **Morning** chosen for the person (any role, Night staff too) and Afternoon and Night greyed. A short line in **red** (Light) or **soft coral** (Dark) says "Close Day was done. Sign in as Morning first." (L/D)
53. [ ] If another shift is forced after the password: "Close Day was done. The first shift of ... is Morning. Sign in as Morning first."
54. [ ] That Morning sign-in asks **no** time question, even at 14:01 or at night.
55. [ ] Once a Morning shift of the new business date exists (open or closed), the normal rules return: Night is allowed when an Afternoon shift of that date is open or from 22:00.
56. [ ] Before Close Day, after midnight (business date still yesterday), Night is allowed.

## I2. Close Day safety (countdown and warning on other devices)
Use two devices or two browsers signed in to the same hotel. Device 1 starts it. Device 2 watches.
57. [ ] Device 1: press **Post room**. Expect: a pop-up with a big number counting down from **30**, "Post room for ... starts in N seconds", and who is still signed in. Buttons: **Stop** and **Pause**. Nothing starts before it reaches 0. (L/D)
58. [ ] Press **Stop** (or Escape). Expect: nothing runs, and the activity log says it was stopped before it started.
59. [ ] Press **Pause**: the number holds and the button says **Continue**. Press Continue: it carries on.
60. [ ] Device 1: press **Close Day**, confirm. Expect: the same 30-second countdown, then the full "Closing the day" screen starts by itself.
61. [ ] Device 2, within about 12 seconds of the countdown starting: the whole page greys out and a pop-up shows **Close Day is starting**, "Business Date from (old date) to (new date)", a shaded pill with **Started by: Name (Shift)** in bold, moving dots, "You will be signed out automatically once it is done.", and "Sign in again as Morning Shift for Business Date (new date)." (L/D)
62. [ ] Every line of that pop-up is on **one line**. A very long username is cut with "..." and stays on one line.
63. [ ] That pop-up has **no button and no close**. Escape, clicking, Tab and typing do nothing behind it.
64. [ ] Device 2, a pop-up window (for example a guest folio) was open: the warning still sits above it.
65. [ ] Device 1 presses **Stop** during the countdown: the warning disappears from Device 2 within about 12 seconds, and Device 2 keeps working.
66. [ ] Close Day finishes: Device 2 is signed out by itself and the warning goes with it. The sign-in offers **Morning** only.
67. [ ] Device 2 has a network delay: the warning goes away by itself **1 minute** after Close Day is done.
68. [ ] Device 1 is switched off in the middle of the countdown: the warning goes away on Device 2 by itself after **5 minutes**.
69. [ ] Someone signs in on Device 2 just after Close Day: they do **not** see an old warning.
70. [ ] Device 1 (the starter) never sees the warning for its own Close Day.
71. [ ] Post room: Device 2 shows "Post room is starting" with "Business Date ..." and "This screen closes by itself when it is done." (no sign-out lines). It disappears after Post room is done.
72. [ ] If Close Day stops with an error on Device 1, the warning disappears from Device 2.

## J. Names on screens, logs and reports
73. [ ] Notes, titles, headers, tables of normal screens show **full** names: Morning, Afternoon, Night (top bar, shift page, cash handover, Close Day messages, dashboard card).
74. [ ] Logs, histories (line, booking, amendments), user logs and **reports** show **M, A, N**.
75. [ ] Reports say "Not counted" for shifts closed without a count, and leave them out of count and difference totals.
76. [ ] Old log lines written before the change still show the full name (expected).

## K. Provider (Rules)
77. [ ] Rules page has: **Simple shifts** (on) and **Night shift after Close Day** (on). Also **Morning first after Close Day** (on): the provider can switch it off for a hotel that has no Morning shift. Turning Simple shifts off brings back the strict cash control (shared float, count at close, no reopen).
78. [ ] While Simple shifts is on, the four old shift rules show "(not used while Simple shifts is on)".

## L. CRM and shared interface (brand/maha/maha-ui.js)
79. [ ] CRM sign-in has person icon, key icon, eye and "Remember me" (ticked). Username is kept only when ticked.
80. [ ] After the emailed-code step the browser offers to save the password.
81. [ ] Every future system uses the same file and the rules in docs/system-ui-standard.md.

## M. Not changed (so you know)
- Strict shift rules still exist for a hotel the provider switches off Simple shifts for.
- Shift hours are the same for every hotel (06-14, 14-22, 22-06); no screen to edit them yet.
- Close Day only on the Night shift is still a rule (it is not removed).
- Close Day safety uses one small hotel setting that syncs like everything else. There is no new cloud table or clock. Other devices see the warning after their next sync (about 12 seconds), so staff still talk to each other.
- The warning is a screen cover, not a hard lock: a save made in the last seconds can still get through.
