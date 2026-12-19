# FrostLink: the story

## The night it is built for

It is 1 a.m. in January in Dhanbad, and it is 4 °C. Outside the station, a man sleeps on cardboard with a thin shawl. A student walking back to the hostel sees him. Today the student has three bad choices: walk on, post about it and hope, or call a friend who might know someone.

FrostLink gives the student a fourth choice. They tap **Help someone**, pick **Blankets**, and the app reads the phone's location. It shows plainly how accurate that is: "±12 m, good fix". They add "near the auto stand, platform 1 side" and send.

The request does not go to everyone. It goes to a few **volunteers nearby whom a manager has met in person**, checked against an original photo ID, and approved for this area. Nobody else sees where the man is. Volunteers see only a rounded area until one of them accepts, and only then the exact spot.

The first volunteer accepts and then their phone dies. FrostLink notices that nobody has moved, gives the place back, and offers it to the next volunteer. It keeps looking **until someone actually turns up**. That is the promise: a report goes from submission to a confirmed outcome, even when people let it down.

## Why it isn't just a helpline

Helplines answer tonight's emergency. Most winter suffering is predictable: the same street, the same shortage, every cold wave. So FrostLink has a second half, **Warmth Missions**.

A Warmth Mission is a small local event with one goal and one date, and it ends with people celebrating together:

- **Collect:** "40 blankets before the cold wave"
- **Cook:** "Khichdi night at the station"
- **Visit:** "Sunday chai with our seniors"
- **Gather:** "Lohri with the shelter next door"

Any resident can ask for one ("Can someone host a khichdi night near the station? I'll cook"). Others nearby can add "I'd join". A manager hosts it and sets roles with limited places (collector, cook, driver, host). People pledge something specific, and the host confirms what actually arrives.

Each mission page shows **the Warm Street**: a row of dark houses at night. One window lights up for every confirmed contribution, and when the goal is met the whole street glows. There is no leaderboard and nobody is ranked. People light something together.

## What it feels like

FrostLink is a neighbourhood at night, not a form. You open the app to **Nearby**: what your area is doing this week, which missions need a cook, which requests have the most "I'd join". Reporting is one big lamp-coloured button away. Status is always an icon and a word, never colour alone, so it works in fog, in sunlight and for people who don't read English fluently.

## What makes it trustworthy

- **People are checked:** volunteers are met and approved by a manager, never by sign-up alone. The server checks permissions on every request, from the database, not from the login token.
- **Locations are protected:** an exact location is readable by only three functions in the whole system, and each read is logged. Everyone else sees a rounded area.
- **It survives failure:** every state change is one conditional database transaction, and timers are idempotent. A replayed or late event changes nothing.
- **It is honest about uncertainty:** the location dial says ±149 m when the fix is rough, and asks for a landmark instead of pretending.

## Built on AWS

The app is built on Amplify Hosting, Cognito (email codes, no passwords), API Gateway, Lambda (Node 22, arm64), DynamoDB, S3, Amazon Location Service (the dark map), Step Functions and EventBridge (the "keep looking" workflow), and SES. The design document lists every service and why it was chosen.
