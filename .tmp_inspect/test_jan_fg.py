import subprocess, os, time
env = os.environ.copy()
env.update({
    'DISPLAY': ':0',
    'XAUTHORITY': '/run/user/1000/.mutter-Xwaylandauth.MTAT03',
    'DBUS_SESSION_BUS_ADDRESS': 'unix:path=/run/user/1000/bus',
    'XDG_RUNTIME_DIR': '/run/user/1000',
    'WAYLAND_DISPLAY': 'wayland-0',
})
p = subprocess.Popen(['/usr/local/bin/jan', '--no-sandbox'], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for i in range(10):
    time.sleep(1)
    print('poll', i, p.poll())
    if p.poll() is not None:
        out = p.stdout.read()
        print('OUTPUT:', out[:4000])
        break
else:
    print('still running pid', p.pid)
    p.terminate()
