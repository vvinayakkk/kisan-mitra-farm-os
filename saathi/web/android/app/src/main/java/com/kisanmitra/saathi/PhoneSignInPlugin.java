package com.kisanmitra.saathi;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseException;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException;
import com.google.firebase.FirebaseTooManyRequestsException;
import com.google.firebase.auth.PhoneAuthCredential;
import com.google.firebase.auth.PhoneAuthOptions;
import com.google.firebase.auth.PhoneAuthProvider;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "PhoneSignIn")
public class PhoneSignInPlugin extends Plugin {

    private String verificationId;
    private PhoneAuthProvider.ForceResendingToken resendToken;

    @PluginMethod
    public void send(PluginCall call) {
        String phone = call.getString("phone");
        if (phone == null) {
            call.reject("Phone number missing", "invalid-phone-number");
            return;
        }
        FirebaseAuth auth = FirebaseAuth.getInstance();
        auth.setLanguageCode("en");
        PhoneAuthOptions.Builder options = PhoneAuthOptions.newBuilder(auth)
            .setPhoneNumber(phone)
            .setTimeout(60L, TimeUnit.SECONDS)
            .setActivity(getActivity())
            .setCallbacks(new PhoneAuthProvider.OnVerificationStateChangedCallbacks() {
                private boolean settled;

                @Override
                public void onCodeSent(String id, PhoneAuthProvider.ForceResendingToken token) {
                    verificationId = id;
                    resendToken = token;
                    if (settled) return;
                    settled = true;
                    call.resolve();
                }

                @Override
                public void onVerificationCompleted(PhoneAuthCredential credential) {
                    if (!settled) {
                        settled = true;
                        call.resolve();
                    }
                    signIn(credential, null);
                }

                @Override
                public void onVerificationFailed(FirebaseException error) {
                    if (settled) return;
                    settled = true;
                    call.reject(error.getMessage(), code(error));
                }
            });
        if (resendToken != null && phone.equals(call.getString("previous"))) options.setForceResendingToken(resendToken);
        PhoneAuthProvider.verifyPhoneNumber(options.build());
    }

    @PluginMethod
    public void confirm(PluginCall call) {
        String code = call.getString("code");
        if (verificationId == null || code == null) {
            call.reject("Request a new code first", "code-expired");
            return;
        }
        signIn(PhoneAuthProvider.getCredential(verificationId, code), call);
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        FirebaseAuth.getInstance().signOut();
        verificationId = null;
        resendToken = null;
        call.resolve();
    }

    private void signIn(PhoneAuthCredential credential, PluginCall call) {
        FirebaseAuth.getInstance().signInWithCredential(credential)
            .continueWithTask(task -> task.getResult().getUser().getIdToken(true))
            .addOnSuccessListener(result -> {
                JSObject data = new JSObject();
                data.put("idToken", result.getToken());
                verificationId = null;
                if (call != null) call.resolve(data);
                else notifyListeners("verified", data);
            })
            .addOnFailureListener(error -> {
                if (call != null) call.reject(error.getMessage(), code(error));
            });
    }

    private static String code(Exception error) {
        if (error instanceof FirebaseTooManyRequestsException) return "too-many-requests";
        if (error instanceof FirebaseAuthInvalidCredentialsException) {
            String message = String.valueOf(error.getMessage());
            return message.contains("phone number") ? "invalid-phone-number" : "invalid-verification-code";
        }
        return "network-request-failed";
    }
}
