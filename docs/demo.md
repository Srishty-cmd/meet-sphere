# MeetSphere demo and interview notes

Start the [local demo](../README.md#try-the-local-demo). Open an organizer session in one browser window and an attendee session in a separate profile or private window. Use the configured or printed password for each account. All names and data are synthetic.

## 90-second walkthrough

| Time | Show | Explain |
| --- | --- | --- |
| 0:00–0:15 | The organizer opens **Campus Tech Talk** from **Dashboard**. | “MeetSphere helps organizers plan a community event and manage registrations in one workspace.” |
| 0:15–0:35 | In **Event Prep**, expand **Campus Tech Talk run of show**. Show its link to the event, or generate a new blueprint and save it. | “Staff can save a preparation plan with the event. This session uses the template fallback, so the demo runs without an AI key.” |
| 0:35–0:55 | Switch to the attendee session and select **Join event**. Return to the organizer dashboard, refresh, and open the participant list. | “Participants can join multiple events when their schedules do not overlap. Public event cards show the count, while organizers can view the roster.” |
| 0:55–1:20 | In **Chatbox**, join **Tech Talk planning** as the attendee. With the organizer already in the chat, send “I’ll bring a laptop for the workshop.” | “The message reaches the other client through Socket.IO and persists in MongoDB. Reconnecting recovers missed messages.” |
| 1:20–1:30 | Show the repository README and CI checks. | “Automated tests cover permissions, concurrent joins, reconnects, and downloading a private attachment after the API restarts.” |

## Résumé bullets

- Built a React, Express, and MongoDB event platform with organizer-only rosters, retry-safe registration, and an AI-assisted planning library with a template fallback.
- Implemented authenticated Socket.IO chat with reconnect recovery and private GridFS attachments. Added GitHub Actions checks for integration tests, the production build, the runtime audit, and attachment persistence across restarts.

## Interview prompts

- **Why REST and WebSockets?** REST is the source of persisted history. Socket.IO supplies live arrivals and deletions. Joining a room before fetching history closes the reconnect gap, and deduplication handles messages seen in both paths.
- **How do you stop double registration?** The participant slot lives on one MongoDB user record. A conditional update lets one concurrent request claim it. Staff, volunteers, and existing registrations keep their existing roster behavior.
- **How are attachments protected?** Membership is checked before upload processing and again on download. Production uploads persist to GridFS, and direct unauthenticated file paths are unavailable.
- **Where would you improve it?** Paginate message history, back rate limits with a shared store before adding API replicas, and configure provider-level admission for restricted video meetings.
