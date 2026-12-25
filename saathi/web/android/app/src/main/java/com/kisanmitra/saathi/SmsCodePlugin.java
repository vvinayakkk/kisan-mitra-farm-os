package com.kisanmitra.saathi;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "SmsCode")
public class SmsCodePlugin extends Plugin {

    private static final Pattern CODE = Pattern.compile("(?<!\\d)(\\d{6})(?!\\d)");
    private BroadcastReceiver receiver;
    private PluginCall pending;

    @PluginMethod
    public void listen(PluginCall call) {
        stop();
        pending = call;
        call.setKeepAlive(true);
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!SmsRetriever.SMS_RETRIEVED_ACTION.equals(intent.getAction())) return;
                Bundle extras = intent.getExtras();
                if (extras == null) return;
                Status status = (Status) extras.get(SmsRetriever.EXTRA_STATUS);
                if (status == null || status.getStatusCode() != CommonStatusCodes.SUCCESS) {
                    finish(null);
                    return;
                }
                Intent consent = extras.getParcelable(SmsRetriever.EXTRA_CONSENT_INTENT);
                if (consent == null || pending == null) {
                    finish(null);
                    return;
                }
                startActivityForResult(pending, consent, "onConsent");
            }
        };
        IntentFilter filter = new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION);
        ContextCompat.registerReceiver(getContext(), receiver, filter, SmsRetriever.SEND_PERMISSION, null, ContextCompat.RECEIVER_EXPORTED);
        SmsRetriever.getClient(getActivity())
            .startSmsUserConsent(null)
            .addOnFailureListener(error -> finish(null));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        finish(null);
        call.resolve();
    }

    @ActivityCallback
    private void onConsent(PluginCall call, ActivityResult result) {
        String code = null;
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            String message = result.getData().getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE);
            if (message != null) {
                Matcher matcher = CODE.matcher(message);
                if (matcher.find()) code = matcher.group(1);
            }
        }
        finish(code);
    }

    private void finish(String code) {
        PluginCall call = pending;
        stop();
        if (call == null) return;
        JSObject data = new JSObject();
        if (code != null) data.put("code", code);
        call.resolve(data);
        call.setKeepAlive(false);
        getBridge().releaseCall(call);
    }

    private void stop() {
        if (receiver != null) {
            try {
                getContext().unregisterReceiver(receiver);
            } catch (IllegalArgumentException ignored) {
            }
            receiver = null;
        }
        pending = null;
    }

    @Override
    protected void handleOnDestroy() {
        stop();
    }
}
