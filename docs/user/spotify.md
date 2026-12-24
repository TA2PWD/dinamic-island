# Connecting Spotify

Playing, pausing, skipping and the lyrics work without this. Connecting adds the heart, the queue and your playlists to
the Music tab. You need **Spotify Premium**, and about five minutes, once.

The island has no access of its own to Spotify: you register a small app under your own account, and only you use it.

1. In the island, open **Music**, move the pointer onto the area above the player, and press the settings button at the
   top right. Press **Connect** in the Spotify row.
2. Press **Open page**. Spotify's developer page opens in your browser. Sign in with your Spotify account and accept the
   terms if asked.
3. Press **Create app**. The name and the description can be anything.
4. Under **Redirect URIs**, add `http://127.0.0.1:8000/callback`. The **Copy** button in the island copies it. Write it
   exactly so: `localhost` does not work.
5. Under the question of which APIs you will use, choose **Web API**. Save.
6. On the app's page, copy the **Client ID**. The client secret is not needed; do not give it to anyone.
7. Paste the ID into the third row in the island and press **Connect**. Agree on the page that opens. When it says that
   Spotify is connected, close it.

## What is kept, and where

- The client ID is in the island's folder on your computer. The permission is in Windows Credential Manager, under
  `Dinamic Island/Spotify`.
- **Disconnect** deletes the permission. To take it back at Spotify too, remove the app under "Apps" in your account
  page.
- The permission lasts six months. Then the island shows **Connect again**.

## When it does not work

| What it says | What to do |
|---|---|
| It did not connect | Compare the client ID and the redirect URI with step 4 and 6 |
| Spotify did not allow it | The account that made the app needs Premium. Another account has to be added under "User Management" on the app's page |
| Spotify did not answer | Check the internet connection, and press **Try again** |
| A playlist opens in Spotify and does not play | Open Spotify, play something once, and try again |
