# FrostLink functional requirements

Dec 18, 2026 · @GORANTLA MOKSHGNA

## Product and scope

FrostLink gets winter problems to a nearby volunteer whom a manager has approved, and keeps looking until someone actually turns up. **No report goes silent.**

It has two halves that feed each other:

- **Respond:** someone reports a need, a road block or a disaster; a nearby volunteer accepts, goes there and reports from the scene.
- **Prepare and celebrate:** Warmth Missions bring people together to collect, cook, visit and gather, and stock the supplies volunteers use.

**Goal for 20 December:** one report goes from submission to confirmed outcome, and survives a volunteer who accepts and then disappears.

| Priority | What is in it |
| --- | --- |
| P0: the demo | Email code sign-in, manager-approved volunteers, three report types, verification labels, duplicate joining, places for several volunteers, automatic reassignment, on-scene reports, live in-app notifications, manager queue |
| P1: next | Warmth Missions, map, Hindi, partial deliveries |
| P2: later | Points, leaderboard, impact charts |

## Report categories

The reporter first picks one of three types, because each needs a different response.

### Someone needs help

A volunteer brings something. The report needs quantity, number of people and a need-by time.

| Category | What it covers |
| --- | --- |
| Blankets | People sleeping outside or in an unheated place without enough cover |
| Warm clothes | Sweaters, jackets, socks or caps, with sizes for adults or children |
| Food and hot drinks | A cooked meal, tea or drinking water needed tonight |
| Transport to shelter | A person who agrees to go to a night shelter but cannot get there |

### Road block

A volunteer checks it from a safe place and warns others. FrostLink does not ask anyone to clear a road.

| Category | What it covers |
| --- | --- |
| Fog or very low visibility | Drivers cannot see vehicles or the road edge ahead |
| Accident or stalled vehicle | A crash or breakdown blocking a lane, hard to see in fog |
| Snow or ice | A road, bridge or slope that is slippery or closed |
| Fallen tree, pole or wire | An obstruction; wires are always treated as live |
| Landslide or damaged road | Rocks, mud, a collapsed edge or a deep hole |

### Disaster

The report screen shows **Call 112** first, and managers are alerted immediately. Volunteers stay outside the danger area and help people who are already out.

| Category | What it covers |
| --- | --- |
| Fire | A home, hut, shelter or market fire, often from a heater or open flame |
| Gas or smoke poisoning | People dizzy or unconscious near a brazier, heater or gas geyser |
| Avalanche or major landslide | People trapped, missing or cut off |
| Building collapse | A wall, roof or temporary shelter has come down |
| Flood or severe storm | Water, hail or wind has forced people out of their homes |
| Severe cold emergency | Many people exposed at once, such as a shelter losing power |

Each road block or disaster needs a category, a description of at least 20 characters, a location, “Is anyone hurt or trapped?” and “Is it still happening?”. The description box prompts: what happened, what is blocked, and what help is already there.

## Roles and permissions

Anyone signed in can report. Volunteering needs a manager’s approval, and managers are appointed by the admin. The server checks every permission, not just the screen.

| Action | Reporter | Approved volunteer | Manager | Admin |
| --- | --- | --- | --- | --- |
| Report an incident | Yes | Yes | Yes | Yes |
| See open help requests, rounded area only | Own only | In approved area | Own area | All |
| See a person’s exact location | Own report | After all four checks | Own area, logged | All, logged |
| Accept a place on an incident | No | Yes, not their own report | Assigns others | Assigns others |
| Report from the scene | No | Only while assigned | Yes | Yes |
| Verify a disaster | No | No, but gives evidence | Yes | Yes |
| Approve or suspend a volunteer | No | No | Own area, never themselves | Yes |
| Confirm delivery | Own report | No | Yes | Yes |
| Host a Warmth Mission (P1) | No | No | Yes | Yes |
| Appoint or remove a manager | No | No | No | Yes |

## Trusting volunteers

Nobody becomes a volunteer automatically. A manager must meet them and approve them by hand.

### How a volunteer is approved

1. **Apply:** they give their full name, a photo, their college or organisation, their area and the help they can offer. They must be 18 or over.
2. **Meet:** a manager meets them in person or on a video call, checks an original photo ID and speaks to one reference.
3. **Agree:** they accept the safety rules, including never taking photos of faces and never sharing a location.
4. **Approve:** the manager chooses the area and job types, then taps Approve. Approval lasts 90 days.

The app records who checked, when, and the type of ID. It never stores the ID number or a copy.

### What each level can do

| Level | How they get it | What they can accept |
| --- | --- | --- |
| Applicant | Signs up | Nothing. They can report and join missions |
| Approved | Manager approval | Help in public places and hazard checks |
| Trusted | Manager’s decision after 3 confirmed jobs, or for someone their organisation already knows | Sensitive incidents too |

No level is ever given by points, ratings or the app itself.

### When an exact location opens

*Diagram: An exact location opens only after every check passes (location access · four checks)*

**Sensitive incidents** involve a child, someone alone who is older, disabled or a woman, or a private home. They need two volunteers, at least one Trusted, and a manager’s release for that incident. A child alone is also directed to Childline 1098 and 112.

If no manager responds to a sensitive incident within 10 minutes, every manager and the admin are alerted, and the reporter sees the numbers to call. The location stays closed.

**Managers** are named people from a partner group, such as an NSS unit, hostel, residents’ association or shelter. The pilot needs at least two, so someone is always reachable.

**What this cannot do:** approval lowers the risk but does not remove it, and someone who has seen a location can remember it. That is why access is narrow, short and logged.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| TRU-1 | New volunteers start as applicants | An applicant receives no offers, and the API refuses an accept | P0 |
| TRU-2 | Only a manager for that area can approve, and never themselves | Any other attempt returns 403 | P0 |
| TRU-3 | Approval records the checker, date, ID type, reference, area and job types | It cannot be saved with one missing | P0 |
| TRU-4 | All four checks run on every location request | Suspending a volunteer closes access on their next request | P0 |
| TRU-5 | Every view of an exact location is logged | A manager can list who saw a location and when | P0 |
| TRU-6 | Sensitive incidents need two people, one Trusted, and a release | The location stays closed if any one is missing | P0 |
| TRU-7 | The reporter sees the volunteer’s first name, photo and approving group | It appears before the volunteer arrives | P0 |
| TRU-8 | “Something is wrong” suspends the volunteer at once | Access closes, their place reopens and a manager is alerted | P0 |
| TRU-9 | Approval expires after 90 days | An expired volunteer goes back to applicant | P1 |

## Incident lifecycle

Every state has an owner and a timer, so an incident always moves forward or reaches a manager.

*Diagram: A missed promise sends the request back to the next volunteer (request lifecycle · main states)*

The table lists every transition for an incident with one volunteer. For road blocks and disasters, the on-scene report counts as proof, a manager confirms instead of the reporter, and there is no need-by time.

| From | Trigger | To | Who or what acts |
| --- | --- | --- | --- |
| OPEN | Volunteer accepts | ASSIGNED | Volunteer; first accept wins |
| OPEN | 30 minutes with no acceptance | ESCALATED | System |
| ASSIGNED | Volunteer taps Start | IN\_PROGRESS | Volunteer |
| ASSIGNED | 15 minutes without Start, or released | OPEN | System or volunteer |
| IN\_PROGRESS | Arrival time passes, then 10 minutes with no reply to a check-in | OPEN | System |
| IN\_PROGRESS | Volunteer releases it | OPEN | Volunteer |
| IN\_PROGRESS | Proof submitted | AWAITING\_CONFIRMATION | Volunteer |
| AWAITING\_CONFIRMATION | Reporter confirms | RESOLVED | Reporter |
| AWAITING\_CONFIRMATION | 12 hours with no answer | RESOLVED, marked unconfirmed | System |
| AWAITING\_CONFIRMATION | Reporter says not received | ESCALATED | Reporter |
| OPEN, ASSIGNED or IN\_PROGRESS | Need-by time passes | ESCALATED | System |
| ESCALATED | Manager reopens or assigns | OPEN or ASSIGNED | Manager |
| ESCALATED | Manager closes without delivery | UNMET | Manager |
| OPEN or ASSIGNED | Reporter cancels | CANCELLED | Reporter |

RESOLVED, UNMET and CANCELLED are final. UNMET stays in the statistics, so failures are visible.

**Incidents that need several people** have a fixed number of places, counted like a semaphore:

- The default is 1 place, or 2 for transport to a shelter and sensitive incidents. A manager can set 1 to 10.
- Accepting takes a place only if one is free. Dropping out or timing out gives back exactly one.
- Offers continue until every place is taken, and each volunteer has their own timers.
- The first to accept is the lead and submits the final outcome. If the lead leaves, the next earliest takes over.
- The incident goes back to OPEN only when nobody is left.

**Search widens in three waves:** 2 km at once, 5 km after 10 minutes, 10 km after 20 minutes. A volunteer who timed out is not offered the same request again.

**Demo mode** divides all timers by 60, so 15 minutes becomes 15 seconds in the video. A banner on screen says it is on.

## On-scene reporting

Only volunteers currently holding a place can report from the scene. Access opens when they start and closes if they drop out, time out or are suspended.

1. **Arrive:** tap “I’m here”. The app compares GPS with the reported place and records “within 200 metres” or “not verified”; weak GPS never blocks the report.
2. **Describe:** choose the situation (as reported, worse, better, already solved, or not found), write what you see, and count the people affected.
3. **Show:** add up to 3 photos, with no faces.
4. **Act:** record what was delivered, mark a hazard as still there or cleared, or ask for more help.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| SCN-1 | Each assigned volunteer can send several on-scene reports | Each is added to the timeline; none can be edited or deleted | P0 |
| SCN-2 | Anyone else is refused | A volunteer who was replaced gets a 403 from the API | P0 |
| SCN-3 | “Ask for more help” creates linked requests | A fire report can open a request for 10 blankets, matched on its own | P0 |
| SCN-4 | “Worse than reported” alerts managers at once | It appears at the top of the manager queue | P0 |
| SCN-5 | Reports survive a lost connection | A draft stays on the phone and is sent once when the network returns | P1 |

## Proof and verification

Anyone can report a disaster immediately, but it is labelled **Unverified** until someone trusted confirms it. Missing proof never delays the 112 prompt or the alert to managers.

The form asks for a photo taken inside the app, which records the time and place. A gallery photo is accepted but marked “not live”. The reporter can skip the photo if taking one is unsafe.

| Label | When it applies | What people see |
| --- | --- | --- |
| Unverified | Every new road block or disaster | Grey, dashed marker with the number of reports |
| Unverified, several reports | 3 or more different accounts describe the same incident | Same marker, and it moves to the top of the manager queue |
| Verified | **Road block:** an approved volunteer reports from the scene. **Disaster:** a manager confirms, using an on-scene report or the police, fire service or district office | Solid marker with the time of the last check |
| Not confirmed | A manager finds no evidence | Removed from the public list; reporters are told why |
| Cleared | A volunteer at the scene or a manager says it is over | Removed after 1 hour |

**A photo or a crowd is not proof by itself.** Photos can be old, edited or AI-made, and several accounts can belong to one person. Both only raise the priority of a check.

An unverified disaster sends at most 2 hazard-check volunteers, who stay at a safe distance. Requests for supplies open after an on-scene report or a manager’s confirmation.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| VER-1 | Label every new hazard Unverified | A report with no photo is accepted and shows the label | P0 |
| VER-2 | Only the rules above can set Verified | Ten reports with photos still show Unverified | P0 |
| VER-3 | Show who verified it and how | The label reads, for example, “Verified by manager, 21:40, on-scene report” | P0 |
| VER-4 | Unverified hazards age out | After 2 hours without a check, they leave the public list but stay in the manager queue | P0 |
| VER-5 | Review repeated false reports | Two marked deliberate by a manager block the account until reviewed; honest mistakes do not count | P1 |

## Duplicate reports

One real event is one **incident**, however many people report it. Each person’s **report** is kept as a separate account inside that incident.

1. **Look nearby:** find open incidents of a related category within the distance and time below. Categories that overlap, such as fire and gas poisoning, are compared with each other.
2. **Compare:** score the match from 0 to 1, using distance (40%), meaning of the description (45%) and time (15%).
3. **Decide:** join, ask or create a new incident, as shown below.

| Type | Distance | Time |
| --- | --- | --- |
| Person needing help | 100 metres | 3 hours |
| Road block | 300 metres | 6 hours |
| Fire, gas, collapse or severe cold | 300 metres | 6 hours |
| Landslide, avalanche, flood or storm | 2 km | 12 hours |

| Score | Road block or disaster | Person needing help |
| --- | --- | --- |
| 0.80 or more | Joined automatically | The reporter is asked |
| 0.55 to 0.79 | The reporter is asked “Is this the same one?” | The reporter is asked |
| Below 0.55 | New incident | New incident |

Help requests are never joined automatically, because two families in need can be a few metres apart. If the reporter does not answer within 2 minutes, a new incident is created and a manager sees the possible match.

Descriptions are compared with [Amazon Titan Text Embeddings V2](https://docs.aws.amazon.com/bedrock/latest/userguide/titan-embedding-models.html), which handles several languages but is optimised for English. Test the two cut-off scores on 30 sample pairs in Hindi, Hinglish and English before relying on them.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| DUP-1 | Join matching hazard reports | Three reports of one fire give 1 incident with 3 reports | P0 |
| DUP-2 | Never lose information when joining | Each text and photo is kept; if any report says someone is hurt, the incident does too | P0 |
| DUP-3 | Handle reports that arrive together | Five sent at the same moment give 1 incident | P0 |
| DUP-4 | Let a manager split or join by hand | A wrong match can be undone, with both histories kept | P0 |
| DUP-5 | Work without the AI model | If the comparison fails, distance and time are used and the reporter is always asked | P0 |
| DUP-6 | Protect privacy in the question | A possible help match shows only its category, age and rough distance | P0 |

For DUP-3, reports from the same map cell are processed one at a time. A second check one minute later catches matches across cell borders.

## Warmth Missions

A Warmth Mission is a small local event with one goal and one date, and it ends with people celebrating together. It prevents next week’s emergency instead of answering tonight’s.

*Diagram: Missions fill the gaps that nightly requests reveal (how missions and requests feed each other)*

If blankets keep running short in an area, FrostLink suggests a blanket mission there. What it collects goes to a **Warmth Point**, a shelf at a hostel, shop or shelter where volunteers pick up stock.

| Mission type | What people do | Goal is counted in | Example |
| --- | --- | --- | --- |
| Collect | Gather blankets and warm clothes | Items dropped off | “40 blankets before the cold wave” |
| Cook | Make and share hot food | Meals served | “Khichdi night at the station” |
| Visit | Check on older people living alone | Homes visited | “Sunday chai with our seniors” |
| Gather | Celebrate with people usually left out | Guests hosted | “Lohri with the shelter next door” |

**How a mission runs**

1. A manager starts one, or accepts a suggestion, and sets the goal, date, place and roles.
2. People pick a role with limited places, such as collector, cook, driver or host.
3. They pledge something specific, such as “2 blankets by Friday”.
4. The host confirms what actually arrives; only confirmed items count.
5. Everyone meets for the closing gathering, and the mission page shows the result.

**The Warm Street:** each mission page shows a dark street at night. One window lights up for every confirmed contribution, so the whole street glows when the goal is met. It replaces a leaderboard: people light something together instead of competing.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| MIS-1 | Create a mission with type, goal, date, place and roles | It appears to signed-in users nearby | P1 |
| MIS-2 | Join or leave a role before the start | A full role refuses new people | P1 |
| MIS-3 | Pledge, then have the host confirm | Pledged and confirmed totals are shown separately | P1 |
| MIS-4 | Light a window for each confirmed contribution | The street updates live on every open phone | P1 |
| MIS-5 | Add confirmed items to a Warmth Point | An assigned volunteer sees the nearest point with stock | P1 |
| MIS-6 | Suggest missions from unmet needs | Three unmet blanket requests in 7 days create a suggestion | P2 |
| MIS-7 | Finish with a result page | It shows the total, the people who took part and an optional group photo | P1 |

For the hackathon, build one Collect mission that ends in a gathering. It is enough to show the whole loop.

## Notifications

Notifications appear only inside the app, arrive by live push, and are best effort. No polling, email, SMS or third-party push service is used.

*Diagram: If notifications fail, requests still work (notification path · three independent parts)*

The core app saves a request and its event together, then moves on. It never calls the notification service or waits for it.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| NOT-1 | Core code has no link to notification code | With the notifier switched off, a request still goes from report to confirmed | P0 |
| NOT-2 | Open apps receive messages over one live connection | A connected phone shows a new offer within 2 seconds in testing | P0 |
| NOT-3 | Every message is saved to the inbox before the live push | Closing and reopening the app shows what was missed | P0 |
| NOT-4 | Live push is tried once, with no retry | A dropped connection is removed and causes no error elsewhere | P0 |
| NOT-5 | Repeated events show one message | Replaying an event does not create a second inbox entry | P0 |
| NOT-6 | The connection looks after itself | The app sends a heartbeat every 5 minutes, reconnects with growing delays, and then fetches missed messages once | P0 |
| NOT-7 | Messages carry no private data | The text has the category and rough distance, never an address or name | P0 |

**Messages sent:** new offer, accepted, on the way, on-scene update, reassigned, escalated, resolved, warning verified or cleared, and mission updates.

**The trade-off:** a closed app receives nothing until it is opened, because waking a closed app needs Google’s, Apple’s or Mozilla’s push service. Two things cover this:

- **On duty mode:** the volunteer keeps the app open, with the screen awake and a sound for each offer. It switches off after 4 hours.
- **Search timers:** an offer nobody sees is treated like any other unanswered offer, so the search widens.

AWS limits behind NOT-6: a connection closes after [10 idle minutes or 2 hours in total](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-execution-service-websocket-limits-table.html).

### Alerts near home (added 18 December by team decision)

Residents can opt in to hear about dangers near where they live. This is the only alert sent to people who are not volunteers. It is still in-app only, so a closed app sees it in the inbox when it is next opened.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| HOM-1 | Any signed-in user may save one home location; it is optional, rounded to about 100 metres, and can be deleted | Deleting it removes it at once, and no alert is sent to that user after that | P0 (added) |
| HOM-2 | A new disaster or road block alerts every opted-in user whose home is within 1 km, at once, labelled Unverified | A test user with a home 800 m away gets the alert; one 1.5 km away does not | P0 (added) |
| HOM-3 | When a manager verifies or clears it, the same users get a second alert with the new label | The second alert names Verified or Cleared | P0 (added) |
| HOM-4 | Help requests never send home alerts | A blankets request near a saved home sends no home alert | P0 (added) |
| HOM-5 | A home location is never shown to anyone else, logged or put in a message | Alerts carry only the category, the label and a rough distance (as `NOT-7`) | P0 (added) |

## Sign-in codes

Users sign in with a one-time code sent by email; there are no passwords. This is the only email FrostLink sends, and it does not pass through the notification service.

Cognito creates and checks the code, and Amazon SES sends it. Cognito needs [its Essentials plan and an SES setup](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html) for this.

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| OTP-1 | A code signs in both new and returning users | A new email address reaches the home screen with one code | P0 |
| OTP-2 | A code works once and expires after 5 minutes | A used or expired code is refused with a clear message | P0 |
| OTP-3 | Resending waits 60 seconds | The button shows a countdown until it can be used | P0 |
| OTP-4 | Guessing is limited | Repeated wrong codes end the attempt, and the user must ask for a new one | P0 |
| OTP-5 | Messages never reveal whether an account exists | Known and unknown addresses see the same screen | P0 |

**Do this today:** new SES accounts can email [only addresses you have verified, up to 200 messages a day](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html). Request production access now, and verify the team’s and testers’ addresses in case approval does not arrive by Sunday.

## Reporting, matching and management

A requirement counts as finished only when its “Done when” test passes on the deployed app.

### Reporting

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| REP-1 | Choose help, road block or disaster, then a category | The form shows only the fields that type needs | P0 |
| REP-2 | Check required fields | The form and the API both name any missing field | P0 |
| REP-3 | Location comes from GPS or a pin, plus a landmark note | The form still works when GPS is denied | P0 |
| REP-4 | Show Call 112 for disasters, and whenever someone is hurt or trapped | The button appears before the rest of the form | P0 |
| REP-5 | Ask whether a child, someone alone or a private home is involved | Yes or “not sure” marks the incident sensitive | P0 |
| REP-6 | Record whether the reporter is staying, and a public meeting point if it is a home | The volunteer sees both once the location opens | P0 |
| REP-7 | Limit each account to 3 open reports | The fourth is refused with a clear message; disasters are exempt | P0 |

### Volunteers, matching and delivery

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| VOL-1 | Approved volunteers set their travel limit and what they can offer now | They cannot widen the area or job types a manager approved | P0 |
| VOL-2 | Go on or off duty | An off-duty volunteer receives no new offers | P0 |
| MAT-1 | Offer an incident only to volunteers approved for that area and job type | Applicants and suspended volunteers never receive an offer | P0 |
| MAT-2 | Offer each wave to the nearest 5 first | The order matches distance in the test data | P0 |
| MAT-3 | Never fill more places than exist | Five people accept 3 places together; 3 succeed and 2 see “Already full” | P0 |
| MAT-4 | Return one place when someone leaves | One dropout reopens exactly 1 place, even if the event is repeated | P0 |
| MAT-5 | Allow one active incident per volunteer | A second accept is refused | P0 |
| DEL-1 | The volunteer gives an arrival time when starting | The reporter sees it on the status page | P0 |
| DEL-2 | Reassign after a missed start or check-in | The next volunteer gets the offer with no human action | P0 |
| DEL-3 | The lead finishes with the quantity delivered or the hazard’s state | The incident cannot move to confirmation without it | P0 |
| DEL-4 | The reporter confirms, or says it was not received | “Not received” goes to the manager queue | P0 |
| DEL-5 | A partial delivery opens an incident for the rest | 3 of 5 blankets delivered opens a linked incident for 2 | P1 |

### Status, map and management

| ID | Requirement | Done when | Priority |
| --- | --- | --- | --- |
| STA-1 | Show a timeline of every change with its time and reason | It explains a reassignment in plain words | P0 |
| STA-2 | List nearby incidents, with filters for type, category, status and label | Every action works from the list, without a map | P0 |
| MAP-1 | Show the same items on a map | Help requests sit at rounded positions | P1 |
| MAN-1 | One manager queue, most urgent first | The order is complaints, disasters, sensitive releases, “worse than reported”, escalations, then volunteer approvals | P0 |
| MAN-2 | Managers act from the queue | They can release, verify, split or join, reassign, reopen, set places and close | P0 |
| MAN-3 | Every manager action is logged with a reason | The admin can read the full log | P0 |
| MAN-4 | The admin appoints and removes managers | A removed manager loses access on their next request | P0 |

## Safety, privacy and quality

FrostLink handles the location of vulnerable people, so these rules are P0.

| ID | Rule |
| --- | --- |
| SAF-1 | FrostLink is not an emergency service. Danger to life is directed to 112. |
| SAF-2 | Volunteers never enter a fire, collapse, slide, flood or gas area, touch wires or direct traffic. They confirm this before accepting a hazard. |
| SAF-3 | For help requests, the API returns a position rounded to about 500 metres until all four trust checks pass. Hiding it only on screen is not enough. |
| SAF-4 | Road block and disaster positions are shown to signed-in users as a warning. If the place is a private home, the position is rounded. The reporter’s name is never shown. |
| SAF-5 | Photos are optional, taken with consent and without faces. Photos of help requests open only with the exact location. |
| SAF-6 | Nobody enters a home alone. Volunteers use the public meeting point where there is one. |
| SAF-7 | Exact help locations, notes and photos are deleted 7 days after closure. The access log, without locations, is kept for 90 days. |
| SAF-8 | Volunteers are not tracked live. GPS is read once, when they tap “I’m here”. |
| QUA-1 | The report form works on a 360-pixel-wide phone and takes under 60 seconds. |
| QUA-2 | If the network drops, the form keeps its data; resending never creates a second report. |
| QUA-3 | Text contrast meets WCAG AA, and status is never shown by colour alone. |
| QUA-4 | All labels live in one language file, so Hindi can be added without code changes. |
| QUA-5 | Times are stored in UTC and shown in IST. |

## AWS design, data and API

Step Functions runs one workflow per place taken and one per incident, and owns their timers. Notifications sit behind an event bus, so either side can fail or change alone.

| Need | AWS service | How it is used |
| --- | --- | --- |
| Web app | Amplify Hosting | Serves the site over HTTPS |
| Sign-in codes | Cognito and SES | Creates, emails and checks the code |
| API | API Gateway and Lambda | Reads approval from the database on every request, so a suspension works at once |
| Data | DynamoDB | A conditional write takes or returns a place, which is the semaphore |
| Timers and reassignment | Step Functions | Waits, widens the search, reassigns, escalates |
| Duplicate check | SQS FIFO and Amazon Bedrock | One report at a time per map cell; Titan embeddings compare descriptions |
| Event path | DynamoDB Streams, EventBridge Pipes, EventBridge, SQS | Carries events out of the core; failed ones go to a dead-letter queue |
| Live push | API Gateway WebSocket and Lambda | Sends to open apps only |
| Photos | S3 | Private bucket with short-lived upload and view links |
| Deployment | AWS SAM | Two separate stacks: core and notifications |

### Data

| Record | Main fields |
| --- | --- |
| User | id, name, photo, role, level, on duty until, travel limit, offers, suspended |
| Approval | user, manager, date, ID type checked, reference, area, job types, expires |
| Incident | id, type, category, sensitive, exact and rounded location, need-by, state, label, places, places taken, lead, version, parent incident |
| Report | id, incident, reporter, description, quantity, people, hurt or trapped, photo, live photo or not, match score |
| Place | incident, volunteer, state, arrival time, taken at, ended at, reason |
| Offer | incident, volunteer, wave, sent at, outcome |
| Scene report | incident, volunteer, time, situation, note, people affected, distance check, photos |
| Verification | incident, label, manager or volunteer, evidence, time |
| Access log | incident, viewer, time, reason |
| Event | id, incident, time, actor, from state, to state, reason |
| Mission, Contribution, Warmth Point (P1) | goal, place, date and roles; item pledged and confirmed; stock by category |

The notification stack keeps its own two tables: **Inbox** (user, event id, message, read) and **Connection** (user, connection id, opened at).

### API

| Method and path | Purpose |
| --- | --- |
| PUT /me | Save profile, offers and duty status |
| POST /volunteer-applications | Apply to volunteer |
| POST /reports | Send a report; takes an idempotency key |
| POST /reports/{id}/match | Answer “Is this the same one?” |
| GET /incidents | List incidents the caller may see |
| GET /incidents/{id} | Details and timeline, with rounded location |
| GET /incidents/{id}/location | Exact location; runs the four checks and logs the view |
| POST /incidents/{id}/accept | Take a place |
| POST /incidents/{id}/start | Start, with an arrival time |
| POST /incidents/{id}/check-in | Reply “still coming” with a new arrival time |
| POST /incidents/{id}/release | Give the place back |
| POST /incidents/{id}/scene-reports | Report from the scene |
| POST /incidents/{id}/finish | Lead submits the outcome |
| POST /incidents/{id}/confirm | Received, or not received |
| POST /incidents/{id}/complaint | “Something is wrong” with a volunteer |
| POST /incidents/{id}/cancel | Reporter cancels |
| POST /photo-links | Get an upload link |
| GET /manager/queue | Everything waiting for this manager |
| POST /manager/volunteers/{id}/decision | Approve, make Trusted, reject or suspend |
| POST /manager/incidents/{id}/decision | Release, verify, split, join, reassign, set places or close |
| POST /admin/managers | Appoint or remove a manager |
| POST /missions (P1) | Create a mission; pledges and confirmations sit under it |

The notification stack has its own API: POST /live/ticket gives a single-use ticket for opening the live connection, and GET /inbox is called once when the app opens or reconnects.

An action that is not valid in the current state returns 409 with the current state, and the app refreshes.

## Build order, tests and final scope

These requirements are final as of 18 December. Anything new goes to P2 until the submission is in. **Exception:** the team added "Alerts near home" (`HOM-1`…`HOM-5`) on 18 December.

P0 needs seven screens: sign-in, report, incident status, volunteer home, active job, volunteer application and manager queue. The inbox is a panel on every screen.

### Build order

Finish each step before starting the next. If time runs out, cut from the bottom.

1. Sign-in, roles, volunteer application and manager approval
2. Help report, places, accepting, and the four location checks
3. Timers, no-show reassignment and confirmation
4. Live notifications and inbox
5. Disaster reports, labels, on-scene reports and manager verification
6. Duplicate joining
7. Road blocks
8. One Collect mission (P1)

### Tests before submission

1. **Unapproved volunteer:** an applicant gets no offers, and a direct API call for a location is refused.
2. **Normal delivery:** report, accept, start, on-scene report, finish and confirm.
3. **No-show:** volunteer A accepts and does nothing; volunteer B gets the offer automatically and delivers.
4. **Places:** five volunteers accept 3 places together; exactly 3 succeed. One drops out; exactly 1 place reopens.
5. **Sensitive incident:** the location stays closed until two volunteers, one Trusted, have accepted and a manager releases it.
6. **Complaint:** the reporter taps “Something is wrong”; the volunteer loses access on the next request.
7. **Disaster:** three people report one fire. It becomes 1 unverified incident with 3 reports, then Verified after an on-scene report and a manager’s decision.
8. **Separate needs:** two families 30 metres apart stay as two incidents unless the reporter says they are the same.
9. **Wrong match:** a manager splits two joined reports, and nothing is lost.
10. **Nobody accepts:** the search widens twice, then the incident reaches the manager queue.
11. **Notifications off:** stop the notifier; tests 2 and 3 still pass.
12. **Missed messages:** close the app, trigger an event, reopen; the message is in the inbox once.
13. **Sign-in code:** a used code and an expired code are both refused.

Tests 1, 3 and 7 are the main scenes of the demo video.

### Not included

- Rescue work, clearing roads or directing traffic
- Heating and electrical repairs
- Automatic ID or police-record checks; managers check identity by hand
- Email, SMS or browser push notifications
- Payments or cash donations
- Chat between users
- Automatic AI decisions about who gets help or whether a disaster is real

### Needed from the team before real use

- [ ] Choose one pilot area: a campus, a colony or one railway station
- [ ] Name two managers and the group they belong to
- [ ] Agree who is reachable at night
- [ ] Have the partner group read and accept the approval steps

Until all four are done, use only test accounts and made-up incidents, including in the demo.
