<?php

use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return (int) $user->id === (int) $id;
});

Broadcast::channel('tender.{tenderId}', function ($user, $tenderId) {
    return \App\Models\Tender::where('id', $tenderId)->where('user_id', $user->id)->exists();
});
