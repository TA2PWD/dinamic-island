# Connecting Google

The Calendar and Notes tabs work without this: your events and notes are then kept only on this computer. Connecting shows the
events of your Google calendars and lets you add, change and delete them, and your notes can be on your phone too. One connection
is for both tabs. It takes about ten minutes, once.

The island has no access of its own to Google: you make a small project under your own account, and only you use it. It
costs nothing. Google changes the wording of its pages now and then, so a button may have a slightly different name.

1. In the island, open **Calendar** and press **Connect to Google**. The steps appear.
2. **The project.** Press **Open the page** in the first row. Sign in with your Google account, make a new project if you are
   asked to (the name can be anything), and turn on the two APIs it names: Google Calendar and Google Drive.
3. **The audience.** Press **Open the page** in the second row. The first time, Google asks for a name for the app and your
   e-mail address. Choose **External** as the audience. Then, under **Test users**, press **Add users** and add the address
   of every account you want to connect.
4. **The client.** Press **Open the page** in the third row, then **Create client**. Choose **Desktop app** as the type.
   Google shows a client ID and a client secret. Keep the page open.
5. Paste both into the fourth row in the island, and press **Connect**.
6. Choose your account on the page that opens. Google warns that it has not verified the app. The app is your own: press
   **Advanced**, then the link that goes on to it. Tick every permission, and agree. When it says that Google is connected,
   close the page.

Another account needs its address under **Test users** (step 3), if it is not there yet, and then step 6: press the letters at the top of the Calendar tab, then **Add a Google account**.

## For the Notes tab

Notes can live in one of your accounts, so that they are on your phone too. Open **Notes**, press the round button at the top
right, choose the account and press **Connect**. The island can only reach the calendar and the Drive folder that it makes itself.

If you connected Google before the two tabs shared one connection, two things are asked for once:

- Google opens again when you press **Connect**; tick every permission.
- The **Google Drive API** has to be on in the same project: open
  [its page](https://console.cloud.google.com/apis/library/drive.googleapis.com), check that your project is chosen at the top,
  and press **Enable**.

## Connecting again every seven days

While a project is in "Testing", Google ends the permission after seven days. The tab then says that the account lost its
connection, and **Reconnect** brings it back.

Only a published project keeps its permission. Google lets you press **Publish app** once the project's **Branding** page has
the addresses of a public home page, a privacy policy and terms of service. If you have such pages, enter them there and
publish; the test users are not needed then. An app that is not verified can be used by at most 100 accounts.

A company or a school may forbid apps it does not know. Then its administrator has to allow yours.

## What is kept, and where

- The client ID and the addresses of your accounts are in the island's folder on your computer, and so are the events that
  were read last, so that they show without internet.
- The client secret and the permission of each account are in Windows Credential Manager, under `Dinamic Island/Google`.
- **Remove**, in an account's calendars, deletes its permission here and takes it back at Google, for the Notes tab too. Your events and notes stay in Google; the notes are on this computer as well.

## When it does not work

| What it says | What to do |
|---|---|
| The client ID or its secret is wrong | Copy both again from the client's page. Its type has to be **Desktop app** |
| Google's page says "Error 403: access_denied", and that the app is being tested | The account is not a test user of your project. Add its address under **Test users**, as in step 3, and connect again |
| Tick every permission | Connect again, and tick all the boxes on Google's page |
| The Calendar API is off in your project | Do step 2 again, in the same project as the client |
| The Drive API is off in your Google project | Turn it on as in "For the Notes tab", in the same project as the client |
| The account lost its connection | Press **Reconnect**. While the project is in "Testing", this happens every seven days |
| Google could not be reached | Check the internet connection. The island tries again every minute |
