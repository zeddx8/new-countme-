<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'countme' => [
        'frontend_url' => env('FRONTEND_URL', 'http://localhost:5173'),
    ],

    'face_matcher' => [
        'url' => env('FACE_MATCHER_URL'),
        'token' => env('FACE_MATCHER_TOKEN'),
    ],

    'sms_online_gh' => [
        'endpoint' => env('SMS_ONLINE_GH_ENDPOINT', 'https://api.smsonlinegh.com/v5/message/sms/send'),
        'api_key' => env('SMS_ONLINE_GH_API_KEY'),
        'sender' => env('SMS_ONLINE_GH_SENDER'),
    ],

];
