import subprocess, os, time, urllib.request, sys
env = os.environ.copy()
env.update({
    'DISPLAY': ':0',
    'XAUTHORITY': '/run/user/1000/.mutter-Xwaylandauth.MTAT03',
    'DBUS_SESSION_BUS_ADDRESS': 'unix:path=/run/user/1000/bus',
    'XDG_RUNTIME_DIR': '/run/user/1000',
    'WAYLAND_DISPLAY': 'wayland-0',
})
logpath = os.path.join(os.path.dirname(__file__), 'jan_launch.log')
if sys.argv[1] == 'hold':
    log = open(logpath, 'ab')
    proc = subprocess.Popen(['/usr/local/bin/jan', '--no-sandbox'], env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    print('launched pid', proc.pid)
    for i in range(20):
        time.sleep(1)
        try:
            r = urllib.request.urlopen('http://127.0.0.1:1337/v1/models', timeout=2)
            print('jan local api status', r.status, r.read()[:600])
            break
        except Exception as e:
            print('wait', i, e)
    print('script holding 3s'); time.sleep(3)
elif sys.argv[1] == 'daemon':
    pid = os.fork()
    if pid > 0:
        print('daemon parent got', pid)
        sys.exit(0)
    os.setsid()
    pid2 = os.fork()
    if pid2 > 0:
        sys.exit(0)
    os.chdir('/')
    devnull = os.open('/dev/null', os.O_RDONLY)
    os.dup2(devnull, 0)
    logfd = os.open(logpath, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
    os.dup2(logfd, 1)
    os.dup2(logfd, 2)
    os.execve('/usr/local/bin/jan', ['/usr/local/bin/jan', '--no-sandbox'], env)
