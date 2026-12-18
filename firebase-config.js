// Firebase web app settings for the Apex buyer accounts.
// These values are public by design (they identify the project, they are not passwords).
// Access to data is controlled by the Firestore security rules in firestore.rules.
// Paste the values from Firebase console > Project settings > Your apps > Web app.
export const firebaseConfig = {
  apiKey: "AIzaSyCl4BYo5eUEh8y5ZBrbvSnEdc-kFRayD3I",
  authDomain: "apex-mobile-group.firebaseapp.com",
  projectId: "apex-mobile-group",
  storageBucket: "apex-mobile-group.firebasestorage.app",
  messagingSenderId: "261761976683",
  appId: "1:261761976683:web:f6e59b98e94d69bdaf642e"
};

// Accounts allowed to open admin.html (must also verify their email in Firebase).
// Keep this list in sync with isAdmin() in firestore.rules.
export const ADMIN_EMAILS = ["sales@apexmobilegroup.com"];

// Web3Forms key already used by the website forms, so new sign-ups and
// quote requests also land in the sales@ inbox.
export const WEB3FORMS_KEY = "973ad01b-bd17-42c3-b64b-08e420d05cbf";
