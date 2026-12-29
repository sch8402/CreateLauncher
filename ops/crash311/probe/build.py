"""python build.py <26.4 runtime directory> <output.jar> using Java 25."""
import json, pathlib, subprocess, sys, tempfile, zipfile
here=pathlib.Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['javac','-proc:none','-encoding','UTF-8','--release','25','-cp',str(pathlib.Path(sys.argv[1])/'*'),
                    '-d',tmp,*map(str,sorted(here.glob('*.java')))],check=True)
    files={
        'fabric.mod.json':json.dumps(dict(schemaVersion=1,id='create_diagnostics',version='1.1.0',
            environment='client',name='Create Crash Diagnostics',mixins=['create_diagnostics.mixins.json'],
            depends={'minecraft':'26.4'})).encode(),
        'create_diagnostics.mixins.json':json.dumps({'required':False,'package':'create.diagnostics.mixin',
            'compatibilityLevel':'JAVA_25','client':['RenderMixin','ReportMixin']}).encode()
    }
    for f in sorted(pathlib.Path(tmp).rglob('*.class')):
        files[f.relative_to(tmp).as_posix()]=f.read_bytes()
    with zipfile.ZipFile(sys.argv[2],'w') as z:
        for k,v in files.items():
            z.writestr(zipfile.ZipInfo(k),v)

