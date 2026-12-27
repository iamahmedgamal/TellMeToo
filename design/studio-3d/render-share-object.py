"""Original physical studio prop: overlapping card formats + raised share glyph.
Run: blender -b -t 4 -P design/studio-3d/render-share-object.py -- /tmp/share-render.png
No logo redesign, stock art, people or user data. Camera sees the actual modeled geometry."""
import bpy,math,sys
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
def mat(name,rgba,rough=.4,metal=0):
 m=bpy.data.materials.new(name);m.diffuse_color=rgba;m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=rgba;p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
 return m
blue=mat('Cobalt lacquer',(.020,.067,.624,1),.32,.07)
cream=mat('Warm porcelain',(.92,.91,.83,1),.45,0)
ink=mat('Deep ink',(.009,.013,.023,1),.48,0)
light=mat('Porcelain glyph',(.93,.95,1,1),.37,0)
def box(name,pos,scale,m,angle=0,bevel=.1):
 bpy.ops.mesh.primitive_cube_add(size=1,location=pos);o=bpy.context.object;o.name=name;o.dimensions=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 o.rotation_euler.z=angle
 b=o.modifiers.new('Rounded crafted edge','BEVEL');b.width=bevel;b.segments=5
 n=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL');o.data.materials.append(m)
 return o
box('Square cream format',(-.69,.26,.14),(2.1,2.1,.24),cream,math.radians(-14),.13)
box('Portrait ink format',(.27,.13,.40),(1.72,2.5,.23),ink,math.radians(9),.13)
box('Cobalt story card',(.44,-.17,.64),(1.65,2.55,.20),blue,math.radians(9),.14)
# Three sculpted porcelain nodes on the top card: physical share symbol.
a=math.radians(9);origin=Vector((.44,-.17,.64))
def point(x,y,z=.17):return origin+Vector((x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a),z))
def rod(name,p,q):
 v=q-p;bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.055,depth=v.length,location=(p+q)/2);o=bpy.context.object;o.name=name;o.rotation_euler=v.to_track_quat('Z','Y').to_euler();o.data.materials.append(light)
 for f in o.data.polygons:f.use_smooth=True
def node(name,p):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,radius=.105,location=p);o=bpy.context.object;o.name=name;o.data.materials.append(light)
 for f in o.data.polygons:f.use_smooth=True
left=point(-.31,0);top=point(.27,.44);bottom=point(.27,-.44)
rod('Share connection upper',left,top);rod('Share connection lower',left,bottom)
for name,p in [('Root',left),('Top',top),('Bottom',bottom)]:node(name,p)
def area(name,loc,power,size,colour):
 bpy.ops.object.light_add(type='AREA',location=loc);l=bpy.context.object;l.name=name;l.data.energy=power;l.data.shape='DISK';l.data.size=size;l.data.color=colour;l.rotation_euler=(Vector((0,0,.3))-l.location).to_track_quat('-Z','Y').to_euler()
area('Softbox key',(-3,-4,7),650,5,(1,.97,.92))
area('Fill',(4,1,5),420,4,(.82,.90,1))
area('Rim',(0,5,4),320,3,(1,1,1))
bpy.ops.object.camera_add(location=(4.2,-6.3,8.8));c=bpy.context.object;c.rotation_euler=(Vector((0,0,.35))-c.location).to_track_quat('-Z','Y').to_euler();c.data.type='ORTHO';c.data.ortho_scale=4.25
s=bpy.context.scene;s.camera=c;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=64;s.cycles.use_denoising=False;s.render.resolution_x=512;s.render.resolution_y=512;s.render.resolution_percentage=100;s.render.film_transparent=True;s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA'
s.world.color=(.22,.22,.22)
s.view_settings.view_transform='AgX'
s.render.filepath=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else '/tmp/share-render.png'
bpy.ops.render.render(write_still=True)
