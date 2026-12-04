<div align="center">
  <img src="./assets/gimikko.png" alt="Gimikko Logo" width="500" height="250">

  <h3>Anong Gimik mo?</h3>
  <hr>
  
</div>



## Running the App

To run Gimikko, install the dependencies first:

```bash
  npm install 
```

Next for previewing, you need android app if ever you dont have you can run it into the web: 

```bash 
   npx expo start 
   localhost:8081
   
   a //for android 
   w //for web
```

> After changing environment variables, run `npx expo start -c` to clear the
> Metro cache. If a UI change seems to be ignored, a stale cache is the usual
> cause.

> If your editor reports an error in
> `node_modules/expo-image-picker/tsconfig.json`, you can ignore it — that file
> is part of the package's internal build setup and is not used by the app.
> `jsconfig.json` tells the editor to treat this as a JavaScript project and
> excludes `node_modules` from the app's source files.

## Project guide

New to the codebase? Read **[docs/DATA_FLOW.md](./docs/DATA_FLOW.md)** — it explains what
each file does, how a tap travels from a screen to Supabase and back, and the
four-step recipe for adding a feature.
