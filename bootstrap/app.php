<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role'               => \Spatie\Permission\Middleware\RoleMiddleware::class,
            'permission'         => \Spatie\Permission\Middleware\PermissionMiddleware::class,
            'role_or_permission' => \Spatie\Permission\Middleware\RoleOrPermissionMiddleware::class,
        ]);

        // ضمان إرجاع الاستجابات بصيغة JSON لجميع مسارات الـ API تلقائياً
        $middleware->statefulApi();

        // Check the endpoint's delegated permission before disclosing shift state.
        $middleware->appendToPriorityList(
            \Illuminate\Auth\Middleware\Authorize::class,
            \Spatie\Permission\Middleware\RoleOrPermissionMiddleware::class
        );
        $middleware->appendToPriorityList(
            \Spatie\Permission\Middleware\RoleOrPermissionMiddleware::class,
            \App\Http\Middleware\PartnerAction::class
        );
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(function (\Illuminate\Http\Request $request, \Throwable $e) {
            return $request->is('api/*') || $request->expectsJson();
        });
    })->create();
