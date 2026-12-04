# Gimikko — Data Flow & File Guide

A short, practical guide to what each file does and how data moves through the
app. Read this before adding a feature.

---

## 1. The big picture

```
App.js
 └─ AuthProvider (context/AuthContext.jsx)   ← knows who is logged in
     └─ login gate
         ├─ logged out → LoginScreen / SignUpScreen
         └─ logged in  → NavigationContainer → RootTabs
                                                 │
                    ┌────────────┬───────────────┼──────────────┐
                    │            │               │              │
                  Home        UpComing        Discover       Profile
                    │            │               │              │
                    └────────────┴───────┬───────┴──────────────┘
                                         │
                                     components/
                                 (cards, sheets, carousel)
                                         │
                                    services/
                          (account.js, events.js)  ← all DB calls
                                         │
                                     lib/supabase.js
                                         │
                                    Supabase (Postgres + Auth + Storage)
```

### The two golden rules

1. **Screens never talk to Supabase directly.**
   A screen calls a function in `services/`. That function calls
   `lib/supabase.js`. This means a table/column change touches one service file,
   not every screen.

2. **Screens share login data through `useAuth()`.**
   Tabs are siblings and cannot pass props to each other. `AuthContext` holds
   `session`, `user`, `profile`, `loading`, `refreshProfile()`, `signOut()`.

---

## 2. A request from tap to screen

Example: *tap an event on **Upcoming** and press Join.*

```
UpComingScreen
  onPress card
    → <EventDetailsModal eventId>
        → services/events.js       fetchEventById()
        → services/events.js       fetchEventAttendees()
        → services/account.js      fetchMyFlagsForEvent()
        → lib/supabase.js          queries events / event_stats /
                                   event_attendees / saved_events
  press Join
    → services/account.js          setJoined()
        → lib/supabase.js          insert/delete in event_attendees
    → refetch details + attendees
    → onChanged() → UpComingScreen reloads its list
```

The same pattern everywhere:

```
UI event → service function → Supabase → service returns data → setState → UI
```

---

## 3. File map

### Root

| File | Purpose |
|---|---|
| `App.js` | App entry. Loads fonts, hides the Android nav bar, wraps everything in `AuthProvider`, and decides: loading / logged-out / logged-in / no-profile. |
| `index.js` | Expo entry point (`registerRootComponent`). Usually never edited. |
| `app.json` | Native app config (name, icons, splash, plugins). |
| `.env` | Supabase URL + publishable key. Never commit secrets. |
| `docs/DATA_FLOW.md` | This guide. |
| `docs/DOCUMENTATION.md` / `docs/SETUP.md` | Older long-form docs / setup steps. |

### `context/`

| File | Purpose |
|---|---|
| `AuthContext.jsx` | One source of truth for “who is logged in.” Listens to `supabase.auth`, loads the matching `profiles` row, exposes `useAuth()`. |

### `navigation/`

| File | Purpose |
|---|---|
| `RootTabs.jsx` | Declares the four tabs: Home, UpComing, Discover, Profile. **Only file to edit when adding a tab.** |
| `CustomTabBar.jsx` | The floating pill tab bar. `THEME` at the top controls colors/sizes. |
| `FadeScreen.jsx` | Fades a tab in when it becomes active. |

### `screens/`

| File | Purpose |
|---|---|
| `LoginScreen.jsx` | Email + password sign-in. |
| `SignUpScreen.jsx` | Creates an account and the matching profile (name, username, locality). |
| `Home.jsx` | Dashboard: stats, Trending carousel, reviews, Recommended carousel. Carousel slides open `EventDetailsModal`; “Write Review” opens `ReviewModal`. |
| `UpComingScreen.jsx` | Calendar list of future events, filtered by locality chips. Cards open `EventDetailsModal`. |
| `DiscoverScreen.jsx` | 2-column event grid with a name/locality search box and category chips (filtered on the phone). Tap a card for its overlay; save/join from there. “+” opens `CreateEventModal`. |
| `ProfileScreen.jsx` | Profile info, stats, saved events, Settings/About popups, logout. Pencil opens `EditProfileModal`; tapping a saved event opens `EventDetailsModal`. |

### `components/`

| File | Purpose |
|---|---|
| `BottomSheet.jsx` | Shared bottom sheet. Wraps content in a `Modal`, provides the X button, dim backdrop, and **swipe-down-to-dismiss** on the grab handle/header (gesture-handler + Reanimated), so it never fights the scrolling body. Used by every form/popup. |
| `EventDetailsModal.jsx` | Event popup: photo, category, date, locality, host, rating, attendee avatars/count, plus working Join, Save and Share buttons. |
| `ReviewModal.jsx` | “Write a Review”: choose an event, tap stars, optional comment, save to `event_reviews`. |
| `CreateEventModal.jsx` | New-event form: name, date, locality, optional category, image. Uploads the image, inserts the event. |
| `EditProfileModal.jsx` | Edit display name, bio, locality. Saves to `profiles`, then refreshes auth profile. |
| `LocalityPicker.jsx` | Reusable chips of localities loaded from `locations`. Used by sign-up, edit profile, new event. |
| `Carousel-Parallax.jsx` | Parallax image carousel. Optional `onPressItem(index)` makes each slide tappable. |
| `Skeleton.jsx` | Pulsing placeholder block used while data loads. |
| `formStyles.js` | Shared label/input/button/error styles for every form. |

### `services/`

| File | Purpose |
|---|---|
| `events.js` | All event data: locations, categories, event list, upcoming events, trending, recommended, latest reviews, event details (with host), attendees, create event, upload image, create/update a review. |
| `account.js` | Account + person data: sign up/in/out, username check, profile read/update, stats, saved/joined lists, save/join toggles. |

### `lib/`

| File | Purpose |
|---|---|
| `supabase.js` | Creates the single Supabase client, wired to AsyncStorage so the login survives app restarts. |

### `utils/`

| File | Purpose |
|---|---|
| `date.js` | `formatDate()` (`2026-10-12` → `Oct 12, 2026`) and `localTodayISO()` (today on the device, not UTC). |

### `supabase/`

| File | Purpose |
|---|---|
| `schema.sql` | Tables, indexes, views, triggers, RLS policies, storage bucket. **Run this first.** Re-run it after schema changes. |
| `seed.sql` | Sample categories, locations, demo people, events, reviews, attendees. Safe to re-run. |

---

## 4. Database, in one view

```
locations ──< profiles ──< events >── categories
                 │            │
                 │            ├──< event_reviews
                 │            ├──< saved_events
                 │            └──< event_attendees
                 │
                 └── profile_stats (view: saved / joined / posted / rating)

event_stats (view: avg_rating / review_count / join_count per event)
```

- `profiles` is created automatically by a trigger when someone signs up.
- `event_reviews` allows **one review per person per event**; the app upserts,
  so reviewing again updates the old review.
- `saved_events` is private; `event_attendees` is public (drives “Trending”).
- Views (`event_stats`, `profile_stats`) do the counting/averaging in the
  database, so the app just reads numbers.

---

## 5. Loading, errors, and state

Every data screen follows the same shape:

```js
const [data, setData] = useState([]);
const [loading, setLoading] = useState(true);
const [refreshing, setRefreshing] = useState(false);
const [error, setError] = useState(null);

const load = useCallback(async () => {
  try {
    setError(null);
    setData(await fetchSomething());
  } catch (e) {
    setError(e.message);
  } finally {
    setLoading(false);
  }
}, [dependencies]);

useFocusEffect(useCallback(() => { load(); }, [load]));
```

- **First load** → `Skeleton` placeholders.
- **Pull-to-refresh** → `refreshing` spinner, old data stays visible.
- **Failure with no data** → error message + “Try again”.
- **Failure with old data** → keep the old data, show the message.

Each screen reloads on tab focus, so changes made in another tab appear when you
switch back.

---

## 6. Buttons and popups

- **Save / Join** are optimistic on Discover (instant flip, undone on failure)
  and server-first inside `EventDetailsModal` (the popup is already a deliberate
  action).
- **BottomSheet** owns dismissal: X, Android back, dim-area tap, or dragging
  the handle/title row down. The gesture is on the header only, so normal
  scrolling of the body always works.
- After a popup changes data, it calls `onChanged` / `onCreated` /
  `onSubmitted`; the parent screen reloads.

---

## 7. Add a feature in four steps

1. **Database** — add a table/column/policy in `supabase/schema.sql`, re-run it.
2. **Service** — add a function in the right `services/*.js` file.
3. **UI** — use the function in a screen or component; handle
   `loading` / `error` / empty.
4. **Flow** — if another screen should see the change, reload on
   `useFocusEffect` or call the parent’s reload callback.

Example: adding “event descriptions”:

1. `schema.sql`: `alter table events add column if not exists description text;`
2. `services/events.js`: add `description` to `EVENT_COLUMNS`.
3. `CreateEventModal.jsx`: add a `TextInput` and pass it to `createEvent`.
4. `EventDetailsModal.jsx`: render `event.description`.

That is the whole loop — schema → service → UI → refresh.

---

## 8. The small user-facing conveniences

These are deliberately simple, and each one is a single screen/component change:

| Feature | Where | How it works |
|---|---|---|
| Search events | Discover | `search` state + `filteredEvents` (`useMemo`). Matches event name or locality; no extra request. |
| Category filter | Discover | `categoryId` state fed by `fetchCategories()`. `null` means “All”. Combined with search in `filteredEvents`. |
| Pick a category when posting | `CreateEventModal` | Chips loaded from `fetchCategories()`; optional (`categoryId` can stay `null`). Passed to `createEvent()`. |
| Open a saved event | Profile | Each saved card is a `TouchableOpacity` that sets `selectedEventId` and opens `EventDetailsModal`. Closing reloads the saved list. |
| Host name | `EventDetailsModal` | `EVENT_COLUMNS` joins `creator:profiles!created_by(display_name)`. |
| Share an event | `EventDetailsModal` | React Native's built-in `Share.share()` — no new dependency. |

**Rule of thumb:** filtering that only needs the already-loaded list happens in
the screen with `useMemo`; anything that needs new rows goes through `services/`.
