# Slack

Slack shows unread messages and mentions without opening Slack. A reply and the user's status can be set
from the island.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See unread direct messages, group messages and mentions in one list.
- Reply from the island, and mark a conversation as read.
- Follow only the channels the user chose.
- Set the Slack status and pause notifications.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Slack, `94:6689`.
- **Tab icon:** the Slack line logo; it fills when selected. See the Tab icons page (`135:1670`),
  number 13.
- **Lead text:** unread messages and mentions, without opening Slack. A reply and the status are given
  from the island.
- **Colours:** unread counts and channel icons are purple; a mention is blue; "online" is green; a
  message that could not be sent is red.

## Screens

Every view has the same top row: four chips, Unread (with a count), Mentions, Channels and Status. In
Unread there are also Mark all as read and New message on the right.

In every list, hovering a row shows that row's buttons in place of its time.

### Unread

Direct messages, groups and mentions in one list, newest first. Read in the island also counts as read
in Slack.

- On the left, one row per conversation: an avatar, a channel mark or a group mark; the name (such as
  "deniz", "#design" or "deniz and 2 others"); the last message or "deniz mentioned you"; and the unread
  count or an `@` for a mention.
- On the right, the selected conversation: the name and whether they are online, Open in channel, the
  unread messages with their times, and a field to reply ("Reply to deniz").

### Replying

The message is typed on the island and sent with Enter. The island takes the keyboard only while typing,
then gives it back to the previous window.

- The conversation, the last messages with their times, and the reply field.
- "Sending marks the conversation as read." Buttons: Open in Slack and Send.

### Mentions

Messages that name the user, thread replies and channel announcements. Ones already read stay grey.

- One row per mention: who and what (such as "deniz mentioned you", "Channel announcement" or "deniz
  replied in a thread"), the channel, and the message.
- Hovering a row shows Open in Slack and Reply.

### Channels

Only the channels the user chose. Slack does not give unread counts for channels, so the island counts
the new messages itself.

- One row per channel: the name, the number of new messages (such as "5 new") or "Muted", and the last
  message with its sender.
- Hovering a row shows Mute and Open in Slack.

### Status

The user's Slack status, and pausing notifications. The status clears by itself when its time is up.

- On the left, the current status and until when (such as "In a meeting, until 15.30"), and choices: In
  a meeting, Focusing, At lunch, Away and Clear.
- On the right, Pause notifications: 30 min, 1 hour, 2 hours, or until tomorrow 09.00. A switch pauses
  them while focus is running (drawn on).

### Other screens

| Screen | What shows |
|---|---|
| Thread | All the replies in a thread; it scrolls when long. The top row has the channel, "thread, 2 replies" and Reply. Each reply with its sender and time |
| New message | One of the recent conversations is chosen, or a name is typed. Choices: to whom (recent people, channels and groups), when (now, or tomorrow 09.00), and the message. Button: Send |
| Could not send | The message typed is not lost, and can be tried again. The top row has the conversation and "not sent" with the time in red. The message, and the reason (such as "No internet connection. You can try again when it is back."). Button: Try again |
| Connecting | At the first open. Each permission asked for is listed: read messages and the channel list, send messages on the user's behalf, mark conversations as read, change the status and notification pause. "Sign-in details are kept in Windows Credential Manager. Some companies need an admin's approval." Button: Connect |
| No unread | "All read. The island tells you when a new message arrives." |
| Settings | Notification and privacy choices. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only icons: channel, reply, read, thread
and group. The message and mention icons come from the GitHub tab, and mute from the SSH tab.

## Data

| Data | Notes |
|---|---|
| The Slack account | Kept in Windows Credential Manager. Also shown on the Settings page |
| Conversations: direct messages, groups and channels, with unread messages, senders and times | |
| Whether a person is online | |
| Mentions: who, where, the message, read or not | Includes thread replies and channel announcements |
| Chosen channels, their new message counts and whether they are muted | The island counts new messages itself |
| The status and until when; the notification pause | |
| Messages that could not be sent | Kept until sent or discarded |

## Actions

- Reply to a conversation or a thread; send a new message now or tomorrow at 09.00.
- Mark a conversation as read, or mark all as read. This also counts as read in Slack.
- Open a conversation, a mention or a channel in Slack.
- Mute a channel.
- Set or clear the status; pause notifications.
- Try sending a message again.
- Connect the account.

## Events

Two events, drawn on the Closed island page (`0:1`). Neither is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Slack message | A direct or group message arrives | 8 s | Direct and group messages only. Reply opens the reply field |
| Slack mention | The user is mentioned, or a channel announcement arrives | 8 s | Reply opens the reply field |

## Settings

Inside the tab, the Settings screen has four switches:

| Setting | Drawn as |
|---|---|
| Show the message's text in the capsule | On |
| Only tell me about direct messages and mentions | On |
| Do not tell me while focus is running | On |
| Sound alert | Off |

On the Settings page, the Accounts section has a Slack row. It is drawn with an expired session in
yellow, and Reconnect.

## Open questions

- How Slack is connected: which app, which permissions, and how often it is read. The project prefers
  polling to webhooks.
- How the island takes the keyboard while typing, and gives it back to the previous window; see
  [input.md](../systems/input.md).
- How a message scheduled for tomorrow 09.00 is sent: by Slack or by the island.
- How the island counts new messages in channels, and from when.
- Whether Mute on a channel mutes it in Slack or only on the island.
- How "Pause while focus is running" and "Do not tell me while focus is running" work with the
  [Timer tab](timer.md)'s focus mode and the quiet hours.
- Which workspaces are shown when the user is in more than one.
- The tab's folder name in `src/tabs/`.
